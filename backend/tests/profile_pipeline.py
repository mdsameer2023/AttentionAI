"""Optional public-image stage benchmark. Not a webcam performance claim."""
import sys,time,json,statistics
from pathlib import Path
from urllib.request import urlopen
import cv2,numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import app.vision.face_detector as module
from app.vision.tracking import DetectionTracker

if __name__=='__main__':
    with urlopen('https://storage.googleapis.com/mediapipe-assets/portrait.jpg',timeout=30) as r:raw=r.read()
    frame=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)
    h,w=frame.shape[:2];frame=cv2.resize(frame,(round(w*640/max(w,h)),round(h*640/max(w,h))))
    detector=module.FaceDetector();tracker=DetectionTracker();records=[];stage={}
    original=module.measurements;task=detector.task
    def geometry(*args):
        t=time.perf_counter();result=original(*args);stage['geometry_ms']=(time.perf_counter()-t)*1000;return result
    class TimedTask:
        def detect_for_video(self,*args):
            t=time.perf_counter();result=task.detect_for_video(*args);stage['inference_ms']=(time.perf_counter()-t)*1000;return result
        def close(self):task.close()
    module.measurements=geometry;detector.task=TimedTask()
    try:
        for i in range(35):
            stage={};start=time.perf_counter();ok,jpg=cv2.imencode('.jpg',frame,[cv2.IMWRITE_JPEG_QUALITY,65]);encoded=time.perf_counter()
            decoded=cv2.imdecode(jpg,cv2.IMREAD_COLOR);ready=time.perf_counter()
            m=detector.observe(decoded,time.monotonic());observed=time.perf_counter()
            tracker.update(m,time.monotonic(),int(time.time()*1000));done=time.perf_counter()
            stage.update(jpeg_encode_ms=(encoded-start)*1000,jpeg_decode_ms=(ready-encoded)*1000,observe_ms=(observed-ready)*1000,tracking_ms=(done-observed)*1000,total_ms=(done-start)*1000)
            if i>=5:records.append(stage.copy())
        print(json.dumps({'source':'public static portrait, 5 warmup + 30 measured frames','median_ms':{k:round(statistics.median(r[k] for r in records),3) for k in records[0]},'note':'No browser capture, network or human webcam accuracy measured.'},indent=2))
    finally:detector.close();module.measurements=original
