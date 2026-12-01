"""MediaPipe Tasks detector. No frame or landmark persistence."""
from pathlib import Path
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from .geometry import measurements

MODEL=Path(__file__).resolve().parents[2]/'models'/'face_landmarker.task'

class FaceDetector:
    def __init__(self):
        if not MODEL.exists():raise RuntimeError('Face model missing. Run python backend/download_model.py from the project root.')
        self.task=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=str(MODEL)),
            running_mode=vision.RunningMode.VIDEO,num_faces=2,
            min_face_detection_confidence=.65,min_face_presence_confidence=.65,min_tracking_confidence=.65))
        self.last_ms=0

    def close(self):self.task.close()

    def observe(self,frame,now):
        self.last_ms=max(self.last_ms+1,int(now*1000))
        rgb=cv2.cvtColor(frame,cv2.COLOR_BGR2RGB)
        result=self.task.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=rgb),self.last_ms)
        count=len(result.face_landmarks)
        if count!=1:return dict(valid=False,face_count=count,reason='Multiple faces detected' if count else 'No face detected',landmarks=[])
        points=[[p.x,p.y] for p in result.face_landmarks[0]]
        h,w=frame.shape[:2]
        data=measurements(points,w,h)
        data.update(face_count=1,landmarks=points if data['valid'] else [])
        gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        box=data.get('bbox')
        if box:
            x1,y1,x2,y2=box;roi=gray[max(0,int(y1*h)):min(h,int(y2*h)+1),max(0,int(x1*w)):min(w,int(x2*w)+1)]
            if roi.size and float(roi.mean())<25:
                data.update(valid=False,reason='Low light: improve lighting',landmarks=[])
        return data

    def detect(self,frame,now):
        """Compatibility for pre-existing legacy API; Phase 2 uses observe()."""
        data=self.observe(frame,now)
        pose=data.get('pose');gaze=data.get('gaze')
        if not data['valid'] or not pose or not gaze:return dict(valid=False,reason=data['reason']),[]
        return dict(valid=True,ear=(data['ear_left']+data['ear_right'])/2,gx=gaze[0],gy=gaze[1],
                    yaw=pose['yaw'],pitch=pose['pitch'],roll=pose['roll']),data['landmarks']
