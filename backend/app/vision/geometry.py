"""Pixel-correct geometry, independent of MediaPipe runtime and temporal state."""
import cv2
import numpy as np

LEFT_EYE = [362, 385, 387, 263, 373, 380]  # subject's left
RIGHT_EYE = [33, 160, 158, 133, 153, 144]
POSE_IDS = [1, 152, 33, 263, 61, 291]
# Camera coordinates: x image-right, y image-down, z away from camera.
# Neutral face: nose toward camera (-z); all other points behind the nose.
FACE_MODEL = np.array([(0,0,0),(0,330,65),(-225,-170,135),(225,-170,135),
                       (-150,150,125),(150,150,125)], dtype=np.float64)

def eye_aspect_ratio(points):
    p = np.asarray(points, dtype=float)
    if p.shape != (6,2) or not np.isfinite(p).all(): return None
    width = np.linalg.norm(p[0]-p[3])
    if width < 2: return None
    value = (np.linalg.norm(p[1]-p[5])+np.linalg.norm(p[2]-p[4]))/(2*width)
    return float(value) if 0 <= value <= .8 else None

def iris_ratio(points, corner_a, corner_b, top, bottom, iris):
    # Project into the eye's own axes: robust to modest roll and non-square frames.
    a,b = points[corner_a],points[corner_b]
    if a[0]>b[0]: a,b=b,a
    axis=b-a; width=np.linalg.norm(axis)
    if width<6: return None
    axis=axis/width; vertical=np.array([-axis[1],axis[0]])
    upper,lower=points[top],points[bottom]
    height=float(np.dot(lower-upper,vertical))
    if height<2: return None
    x=float(np.dot(points[iris]-a,axis)/width)
    y=float(np.dot(points[iris]-upper,vertical)/height)
    if not (-.15<=x<=1.15 and -.25<=y<=1.25):return None
    return x,y

def estimate_pose(image_points, width, height):
    points=np.asarray(image_points,dtype=np.float64)
    if points.shape!=(6,2) or not np.isfinite(points).all():return None
    if np.linalg.norm(points[2]-points[3])<12:return None
    camera=np.array([[width,0,width/2],[0,width,height/2],[0,0,1]],dtype=np.float64)
    try:
        ok,rvec,tvec=cv2.solvePnP(FACE_MODEL,points,camera,np.zeros((4,1)),flags=cv2.SOLVEPNP_ITERATIVE)
        if not ok or tvec[2,0]<=0:return None
        rotation,_=cv2.Rodrigues(rvec)
        pitch,yaw,roll=map(float,cv2.RQDecomp3x3(rotation)[0])
        projected,_=cv2.projectPoints(FACE_MODEL,rvec,tvec,camera,np.zeros((4,1)))
        residual=float(np.sqrt(np.mean(np.sum((projected[:,0]-points)**2,axis=1))))
        eye_width=np.linalg.norm(points[2]-points[3])
        if residual>max(4,eye_width*.12) or abs(yaw)>75 or abs(pitch)>65 or abs(roll)>65:return None
        return dict(yaw=yaw,pitch=pitch,roll=roll,reprojection_error=residual)
    except cv2.error:return None

def measurements(landmarks,width,height):
    p=np.asarray(landmarks,dtype=float)
    if p.ndim!=2 or p.shape[0]<478 or p.shape[1]<2 or not np.isfinite(p).all():
        return dict(valid=False,reason='Missing or invalid landmarks')
    p=p[:,:2]
    if np.any(p<-.05) or np.any(p>1.05):return dict(valid=False,reason='Face is partially outside the frame')
    pts=p*[width,height]
    left=eye_aspect_ratio(pts[LEFT_EYE]);right=eye_aspect_ratio(pts[RIGHT_EYE])
    if left is None or right is None:return dict(valid=False,reason='Eye landmarks are unreliable')
    ratios=[iris_ratio(pts,*ids) for ids in [(33,133,159,145,468),(362,263,386,374,473)]]
    gaze=None
    if all(r is not None for r in ratios) and np.max(np.abs(np.array(ratios[0])-ratios[1]))<.3:
        gaze=np.mean(ratios,axis=0).tolist()
    pose=estimate_pose(pts[POSE_IDS],width,height)
    box=[float(p[:,0].min()),float(p[:,1].min()),float(p[:,0].max()),float(p[:,1].max())]
    return dict(valid=True,reason='Face detected',ear_left=left,ear_right=right,
                gaze=gaze,pose=pose,bbox=box)

def gaze_direction(x,y,tx=.18,ty=.25):
    if x is None or y is None:return 'UNKNOWN'
    if abs(x)>tx:return 'RIGHT' if x>0 else 'LEFT'
    if abs(y)>ty:return 'DOWN' if y>0 else 'UP'
    return 'CENTER'

def head_direction(yaw,pitch,roll,turn=22,tilt=20):
    if any(v is None for v in (yaw,pitch,roll)):return 'UNKNOWN'
    if abs(yaw)>turn:return 'LEFT' if yaw>0 else 'RIGHT'
    if abs(pitch)>turn:return 'DOWN' if pitch>0 else 'UP'
    if abs(roll)>tilt:return 'TILTED'
    return 'FORWARD'
