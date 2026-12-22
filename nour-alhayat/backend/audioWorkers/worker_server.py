import base64
import json
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(os.environ.get('AUDIO_WORKER_TMP', '/tmp/nour-audio-worker'))
ROOT.mkdir(parents=True, exist_ok=True)
TOKEN = os.environ.get('AUDIO_WORKER_SERVICE_TOKEN', '')

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        return

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health': self.send_json(200, {'ok': True, 'service': 'nour-audio-workers'}); return
        self.send_json(404, {'error': 'not found'})

    def do_POST(self):
        if self.path != '/process': self.send_json(404, {'error': 'not found'}); return
        if TOKEN and self.headers.get('x-worker-token') != TOKEN: self.send_json(401, {'error': 'invalid worker token'}); return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size > int(os.environ.get('AUDIO_WORKER_MAX_BYTES', 100 * 1024 * 1024)): raise ValueError('audio payload too large')
            request = json.loads(self.rfile.read(size))
            provider = request['provider']; model = request.get('model', '')
            if provider not in {'rnnoise', 'deepfilternet', 'demucs'}: raise ValueError('unsupported provider')
            with tempfile.TemporaryDirectory(dir=ROOT) as temp:
                source = Path(temp) / 'input.wav'; output = Path(temp) / 'output.wav'
                source.write_bytes(base64.b64decode(request['audioBase64'], validate=True))
                command = ['python3', '/app/audioWorkers/model_runner.py', '--provider', provider, '--input', str(source), '--output', str(output), '--model', model]
                subprocess.run(command, check=True, timeout=int(os.environ.get('AUDIO_WORKER_PROCESS_TIMEOUT_S', '300')), capture_output=True, text=True)
                self.send_json(200, {'provider': provider, 'audioBase64': base64.b64encode(output.read_bytes()).decode()})
        except subprocess.CalledProcessError as exc:
            self.send_json(502, {'error': (exc.stderr or str(exc))[-2000:]})
        except Exception as exc:
            self.send_json(400, {'error': str(exc)})

ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '3001'))), Handler).serve_forever()
