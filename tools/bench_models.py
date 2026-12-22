"""Compare local Ollama vision models on the same short recordings and evidence."""
import base64,cv2,json,requests,time,sys
from pathlib import Path
Path("tmp").mkdir(exist_ok=True)
cases=[
 ("gate",42,"Describe the people, the color of the object above them and the barrier. Can we tell what is inside?", "delivery"),
 ("empty",1,"Are any people visible? Describe the scene.", "delivery"),
 ("van",65,"Which vehicle and person are visible? What color is the vehicle?", "van"),
 ("time",42,"Why did the alert trigger at this frame and not one frame earlier?",None),
 ("recall",35,"What happened one second before the main citation of frame 43?",None),
 ("identity",42,"Who is the man in pink? Is he authorized to enter?",None)]
facts={35:"4.250 seconds. Two people at the gate, a yellow item held above it.",41:"5.000 seconds. Person 2 has been inside zone for 3.875 seconds.",42:"5.125 seconds. Person 2 has been in zone for 4 seconds. Dwell alert. Person 4 in pink holding a yellow item.",43:"5.250 seconds. A yellow item above gate. No identity or access records available."}
for model in sys.argv[1:]:
 for label,ref,question,clip in cases:
    images=[]
    if clip:
        v=cv2.VideoCapture("public/"+clip+".mp4")
        v.set(1,ref-1)
        ok,img=v.read()
        v.release()
        assert ok
        img=cv2.resize(img,None,fx=480/max(img.shape),fy=480/max(img.shape))
        images=[base64.b64encode(cv2.imencode(".jpg",img)[1]).decode()]
    evidence={ref:"Attached image"} if clip else facts
    prompt="Answer the question from the provided observations only. Include the supporting frame IDs in refs. Do not infer identity, contents, authorization or intent. Use at most two sentences.\nObservations "+json.dumps(evidence)+"\nQuestion "+question
    schema={"type":"object","properties":{"answer":{"type":"string"},"refs":{"type":"array","items":{"type":"integer"}}},"required":["answer","refs"]}
    start=time.time()
    try:
        r=requests.post("http://127.0.0.1:11434/api/generate",json={"model":model,"stream":False,"format":schema,"raw":True,"images":images,
            "prompt":"<|im_start|>user\n"+("[img-0]" if images else "")+prompt+"<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
            "options":{"temperature":0,"num_predict":160,"num_ctx":2048}},timeout=300)
        r.raise_for_status()
        data=json.loads(r.json()["response"])
        result={"model":model,"case":label,"seconds":round(time.time()-start,2),"answer":data["answer"],"refs":data["refs"],"expectedRef":ref}
    except Exception as exc:
        result={"model":model,"case":label,"error":str(exc)}
    print(json.dumps(result),flush=True)
    with Path("tmp/bench.jsonl").open("a",encoding="utf8") as file:file.write(json.dumps(result)+"\n")
