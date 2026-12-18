import json
import sys

from pytubefix import YouTube

url, media_type = sys.argv[1], sys.argv[2]
video = YouTube(url)
if media_type == "audio":
    stream = video.streams.filter(only_audio=True).order_by("abr").desc().first()
else:
    stream = video.streams.filter(progressive=True, file_extension="mp4").order_by("resolution").desc().first()
if stream is None:
    raise RuntimeError("pytubefix لم يعثر على stream مناسب")
print(json.dumps({"url": stream.url}))
