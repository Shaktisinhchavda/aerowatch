"""Fill missing frame notes with Qwen3-VL. Each tile is an actual decoded frame."""
import json, base64, sys
from pathlib import Path
import cv2
import numpy as np
import requests

def infer(batch):
    w,h=256,160
    cols=4 if len(batch)>6 else 3
    sheet=np.zeros((((len(batch)+cols-1)//cols)*h,cols*w,3),dtype=np.uint8)
    for i,(_,im) in enumerate(batch):
        scale=min(w/im.shape[1],(h-17)/im.shape[0])
        pic=cv2.resize(im,None,fx=scale,fy=scale)
        y,x=(i//cols)*h,(i%cols)*w
        cv2.putText(sheet,str(i+1),(x+w//2-6,y+14),0,.53,(255,255,255),1,cv2.LINE_AA)
        x+=(w-pic.shape[1])//2
        sheet[y+17:y+17+pic.shape[0],x:x+pic.shape[1]]=pic
    keys=[str(i+1) for i in range(len(batch))]
    schema={"type":"object","properties":{k:{"type":"string"} for k in keys},"required":keys}
    prompt=(f"These are {len(keys)} ordered video frames. For each numbered image in reading order, "
            "describe visible activity in 4 to 7 words. Describe people or vehicles. No inference about intent, identity, or location. "
            "Use identical text if the scene is unchanged.")
    response=requests.post("http://127.0.0.1:11434/api/generate",json={
        "model":"qwen3-vl:2b","stream":False,"raw":True,"format":schema,
        "prompt":"<|im_start|>user\n[img-0]"+prompt+"<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
        "images":[base64.b64encode(cv2.imencode(".jpg",sheet)[1]).decode()],
        "options":{"temperature":0,"num_ctx":2048,"num_predict":450}
    },timeout=300)
    response.raise_for_status()
    parsed=json.loads(response.json()["response"])
    return {key:parsed[str(i+1)].strip() for i,(key,_) in enumerate(batch)}

for name in sys.argv[1:]:
    target=Path("public")/(name+".notes.json")
    notes=json.loads(target.read_text()) if target.exists() else {}
    cap=cv2.VideoCapture("public/"+name+".mp4")
    count=len(json.loads(Path("public/"+name+".json").read_text()))
    batch=[]
    for i in range(1,count+1):
        ok,image=cap.read()
        if not ok:raise RuntimeError(i)
        if str(i) not in notes:
            batch.append((str(i),image))
        if batch and (len(batch)==12 or i==count):
            result=infer(batch)
            if not all(result.values()):raise ValueError("Missing description")
            notes.update(result)
            print(name,len(notes),next(iter(result.values())),flush=True)
            target.write_text(json.dumps(dict(sorted(notes.items(),key=lambda x:int(x[0]))),indent=2))
            batch=[]
    cap.release()
