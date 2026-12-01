"""Optional online smoke check using Google's public test portrait, never a webcam."""
import sys,time,json
from pathlib import Path
from urllib.request import urlopen
import cv2
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.vision.face_detector import FaceDetector
from app.vision.tracking import DetectionTracker

if __name__=='__main__':
    with urlopen('https://storage.googleapis.com/mediapipe-assets/portrait.jpg',timeout=30) as response:
        frame=cv2.imdecode(np.frombuffer(response.read(),np.uint8),cv2.IMREAD_COLOR)
    assert frame is not None
    h,w=frame.shape[:2];frame=cv2.resize(frame,(round(w*640/max(w,h)),round(h*640/max(w,h))))
    detector=FaceDetector();tracker=DetectionTracker()
    try:
        start=time.monotonic();m=detector.observe(frame,start)
        r=tracker.update(m,start,int(time.time()*1000))
        print(json.dumps({k:v for k,v in r.items() if k not in ('landmarks','face_bbox')},indent=2))
        assert m['face_count']==1 and m['valid']
        assert r['ear_left'] is not None and r['ear_right'] is not None
        assert r['yaw'] is not None, 'Public portrait pose rejected'
        print('Raw gaze geometry:',m.get('gaze'))
        tracker.calibrate(start)
        for i in range(1,34):
            m=detector.observe(frame,start+i*.1)
            r=tracker.update(m,start+i*.1,int(time.time()*1000))
        print('Calibration:',r['calibration'],'gaze:',r['gaze_direction'])
        assert r['calibrated'] and r['gaze_direction']=='CENTER'
        # Keep both faces large enough for the detector; restart for a scene cut.
        h,w=frame.shape[:2]
        tile=frame[:min(h,w),:]
        two=np.concatenate([tile,tile],axis=1)
        detector.close();detector=FaceDetector()
        m=detector.observe(two,start+4)
        print('Two-portrait face count:',m['face_count'])
        assert m['face_count']==2 and not m['valid'] and m['landmarks']==[]
    finally:detector.close()
