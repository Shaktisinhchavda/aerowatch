"""Create reproducible local caption caches. Start Ollama with qwen3-vl:2b installed."""
import sys, base64, json
from pathlib import Path
import requests, cv2

MODEL = "qwen3-vl:2b"
PROMPT = ("In one short sentence, describe visible people, their actions and any objects "
          "they are holding. If there are no people, describe the scene. Be literal. "
          "Do not infer motives, names, location, or unseen events. At most 22 words.")
def annotate(name):
    folder = Path("public")
    source = folder / (name + ".mp4")
    frames = json.loads((folder / (name + ".json")).read_text())
    target = folder / (name + ".notes.json")
    captions = json.loads(target.read_text()) if target.exists() else {}
    video = cv2.VideoCapture(str(source))
    for index, row in enumerate(frames):
        ok, image = video.read()
        if not ok:
            raise ValueError(f"Decode failed at {index}")
        key = str(index+1)
        if key in captions or (name != "delivery" and index % round(video.get(5)) and index != len(frames)-1):
            continue
        ratio = 480/max(image.shape)
        pixels = cv2.resize(image, None, fx=ratio, fy=ratio)
        image64 = base64.b64encode(cv2.imencode(".jpg",pixels)[1]).decode()
        response = requests.post("http://127.0.0.1:11434/api/generate", json={
            "model":MODEL, "stream":False, "think":False,"format":{"type":"object","properties":{"caption":{"type":"string"}},"required":["caption"]},
            "raw":True,"images":[image64],
            "prompt":"<|im_start|>user\n[img-0]"+PROMPT+"<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
            "options":{"temperature":0,"num_predict":256,"num_ctx":2048}
        }, timeout=180)
        response.raise_for_status()
        text = response.json()["response"].strip()
        if not text:
            raise ValueError("No caption returned")
        print(name, key, text, flush=True)
        captions[key] = json.loads(text)["caption"]
        target.write_text(json.dumps(captions,indent=2))
    video.release()

for clip in sys.argv[1:]:
    annotate(clip)

