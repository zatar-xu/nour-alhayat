import base64
import json
import os
import subprocess
import tempfile
import threading
import uuid
import resource
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(os.environ.get('AUDIO_WORKER_TMP', '/tmp/nour-audio-worker'))
ROOT.mkdir(parents=True, exist_ok=True)
TOKEN = os.environ.get('AUDIO_WORKER_SERVICE_TOKEN', '')
JOBS = {}
JOBS_LOCK = threading.Lock()

def run_async(job_id, provider, model, source, output, temp):
    started = time.perf_counter(); before = resource.getrusage(resource.RUSAGE_CHILDREN)
    try:
        command = ['python3', '/app/audioWorkers/model_runner.py', '--provider', provider, '--input', str(source), '--output', str(output), '--model', model]
        subprocess.run(command, check=True, timeout=int(os.environ.get('AUDIO_WORKER_PROCESS_TIMEOUT_S', '300')), capture_output=True, text=True)
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        payload = {'status': 'completed', 'provider': provider, 'audioBase64': base64.b64encode(output.read_bytes()).decode(),
                   'metrics': {'processingMs': round((time.perf_counter() - started) * 1000),
                               'childCpuMs': round(((after.ru_utime - before.ru_utime) + (after.ru_stime - before.ru_stime)) * 1000),
                               'maxRssKb': after.ru_maxrss}}
    except subprocess.CalledProcessError as exc:
        payload = {'status': 'failed', 'error': (exc.stderr or str(exc))[-2000:]}
    except Exception as exc:
        payload = {'status': 'failed', 'error': str(exc)}
    with JOBS_LOCK:
        JOBS[job_id] = payload

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        return

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health': self.send_json(200, {'ok': True, 'service': 'nour-audio-workers'}); return
        if self.path.startswith('/process/'):
            job_id = self.path.rsplit('/', 1)[-1]
            if TOKEN and self.headers.get('x-worker-token') != TOKEN: self.send_json(401, {'error': 'invalid worker token'}); return
            with JOBS_LOCK: job = JOBS.get(job_id)
            if not job: self.send_json(404, {'error': 'job not found'}); return
            if job.get('status') == 'running': self.send_json(202, job); return
            self.send_json(200 if job.get('status') == 'completed' else 502, job); return
        self.send_json(404, {'error': 'not found'})

    def do_POST(self):
        if self.path != '/process': self.send_json(404, {'error': 'not found'}); return
        if TOKEN and self.headers.get('x-worker-token') != TOKEN: self.send_json(401, {'error': 'invalid worker token'}); return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size > int(os.environ.get('AUDIO_WORKER_MAX_BYTES', 100 * 1024 * 1024)): raise ValueError('audio payload too large')
            request = json.loads(self.rfile.read(size))
            provider = request['provider']; model = request.get('model', '')
            if provider not in {'rnnoise', 'deepfilternet', 'demucs', 'onnx', 'dpdfnet', 'mossformer2'}: raise ValueError('unsupported provider')
            with tempfile.TemporaryDirectory(dir=ROOT) as temp:
                source = Path(temp) / 'input.wav'; output = Path(temp) / 'output.wav'
                source.write_bytes(base64.b64decode(request['audioBase64'], validate=True))
                if provider == 'demucs':
                    # Demucs CPU inference may exceed Railway's HTTP proxy
                    # window. Keep the request short and let the bridge poll
                    # the same worker for the completed binary result.
                    job_id = uuid.uuid4().hex
                    persistent = ROOT / job_id; persistent.mkdir(parents=True, exist_ok=True)
                    persistent_source = persistent / 'input.wav'; persistent_output = persistent / 'output.wav'
                    persistent_source.write_bytes(source.read_bytes())
                    with JOBS_LOCK: JOBS[job_id] = {'status': 'running', 'provider': provider}
                    threading.Thread(target=run_async, args=(job_id, provider, model, persistent_source, persistent_output, persistent), daemon=True).start()
                    self.send_json(202, {'status': 'running', 'jobId': job_id, 'provider': provider}); return
                started = time.perf_counter(); before = resource.getrusage(resource.RUSAGE_CHILDREN)
                command = ['python3', '/app/audioWorkers/model_runner.py', '--provider', provider, '--input', str(source), '--output', str(output), '--model', model]
                subprocess.run(command, check=True, timeout=int(os.environ.get('AUDIO_WORKER_PROCESS_TIMEOUT_S', '300')), capture_output=True, text=True)
                after = resource.getrusage(resource.RUSAGE_CHILDREN)
                self.send_json(200, {'provider': provider, 'audioBase64': base64.b64encode(output.read_bytes()).decode(),
                                     'metrics': {'processingMs': round((time.perf_counter() - started) * 1000),
                                                 'childCpuMs': round(((after.ru_utime - before.ru_utime) + (after.ru_stime - before.ru_stime)) * 1000),
                                                 'maxRssKb': after.ru_maxrss}})
        except subprocess.CalledProcessError as exc:
            self.send_json(502, {'error': (exc.stderr or str(exc))[-2000:]})
        except Exception as exc:
            self.send_json(400, {'error': str(exc)})

ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '3001'))), Handler).serve_forever()
