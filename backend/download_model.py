from pathlib import Path
from urllib.request import urlretrieve
path=Path(__file__).parent/'models'/'face_landmarker.task'
path.parent.mkdir(exist_ok=True)
urlretrieve('https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',path)
print(f'Downloaded face model ({path.stat().st_size:,} bytes)')
