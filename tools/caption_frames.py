"""Caption frames one image at a time with Qwen3-VL 4B. Resumable: finished frames are skipped.

Usage: python tools/caption_frames.py lot:8 sidewalk gate van door
"lot:8" reads every 8th frame. The app carries a note forward to the unread frames in between.
Results go to tmp/cap/<clip>.json. Copy them to public/<clip>.notes.json after checking them.
"""
import base64, json, re, sys, time
from pathlib import Path
import cv2, requests

MODEL = "qwen3-vl:4b"
SCENES = {
    "delivery": ("a home's gate camera", "the people (how many, clothing, which side of the gate, what they hold or do) and the gate (open or closed)"),
    "sidewalk": ("a security drone's video of a street corner", "the people (how many, where, what they do or hold) and the vehicles (color, type, stopped or moving)"),
    "gate": ("a security drone's video of a toll plaza", "the vehicles (how many, color, type, at a booth or moving) and any visible people"),
    "lot": ("a security drone's video of a parking lot", "the vehicles (color, type, parked or moving), the empty areas and any visible people"),
    "door": ("a front door camera", "the people (how many, clothing, what they do or carry) and where they are relative to the house and door"),
    "van": ("a roadside camera", "the people (how many, clothing, what they do or carry) and the vehicles (color, type, doors open or closed)"),
}

def prompt(clip):
    scene, subject = SCENES[clip]
    return (f"This is one frame from {scene}. In at most 35 words, describe {subject}. "
            "Be literal and mention only what is visible. Do not guess identity, intent or events outside the frame.")

def tidy(text):
    text = " ".join(text.split())
    if text and text[-1] not in ".!?":  # drop a sentence cut off by the token limit
        cut = max(text.rfind(". "), text.rfind("? "))
        text = text[: cut + 1] if cut > 20 else text + "."
    return text

def caption(clip, image):
    ratio = min(1, 768 / max(image.shape[:2]))
    pixels = cv2.resize(image, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)
    data = base64.b64encode(cv2.imencode(".jpg", pixels)[1]).decode()
    r = requests.post("http://127.0.0.1:11434/api/generate", timeout=240, json={
        "model": MODEL, "stream": False, "raw": True, "images": [data],
        "prompt": "<|im_start|>user\n[img-0]" + prompt(clip) + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
        "options": {"temperature": 0, "num_ctx": 2048, "num_predict": 80},
    })
    r.raise_for_status()
    return tidy(r.json()["response"])

Path("tmp/cap").mkdir(parents=True, exist_ok=True)
for arg in sys.argv[1:]:
    clip, _, step = arg.partition(":")
    step = int(step or 1)
    target = Path(f"tmp/cap/{clip}.json")
    notes = json.loads(target.read_text(encoding="utf8")) if target.exists() else {}
    count = len(json.loads(Path(f"public/{clip}.json").read_text()))
    video = cv2.VideoCapture(f"public/{clip}.mp4")
    started = time.time()
    for i in range(1, count + 1):
        ok, image = video.read()
        if not ok:
            raise RuntimeError(f"Decode failed at frame {i}")
        if str(i) in notes or ((i - 1) % step and i != count):
            continue
        text = caption(clip, image)
        if not text:
            raise RuntimeError(f"Empty caption at frame {i}")
        notes[str(i)] = text
        target.write_text(json.dumps(notes, indent=1, ensure_ascii=False), encoding="utf8")
        print(clip, i, text, flush=True)
    print(clip, len(notes), "notes", round(time.time() - started), "s", flush=True)
