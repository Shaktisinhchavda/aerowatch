"""One-sentence video summary from four frames in time order, read together by Qwen3-VL 4B.

Prints candidates. Compare each with the sheet in tmp/cap/<clip>-sheet.jpg before using it.
"""
import base64, json, sys
import cv2, numpy as np, requests
CLIPS = {"delivery": "home gate camera", "door": "front door camera", "van": "roadside camera",
         "sidewalk": "drone over a street corner", "gate": "drone over a toll plaza", "lot": "drone circling a parking lot"}
for clip in sys.argv[1:] or CLIPS:
    n = len(json.load(open(f"public/{clip}.json")))
    video = cv2.VideoCapture(f"public/{clip}.mp4")
    images = []
    for i in range(n):
        ok, f = video.read()
        if i in {round(n * x) for x in (0.14, 0.38, 0.62, 0.88)}:
            r = 512 / max(f.shape[:2])
            images.append(cv2.resize(f, None, fx=r, fy=r, interpolation=cv2.INTER_AREA))
    cv2.imwrite(f"tmp/cap/{clip}-sheet.jpg", np.vstack([np.hstack(images[:2]), np.hstack(images[2:])]))
    prompt = (f"These four images are frames in time order from one short video: a {CLIPS[clip]}. "
              "The same people and vehicles appear in several frames. In one plain sentence of at most 28 words, "
              "say what happens over the video. State only what is visible. Do not guess identity, intent or the contents of packages.")
    r = requests.post("http://127.0.0.1:11434/api/generate", timeout=200, json={
        "model": "qwen3-vl:4b", "stream": False, "raw": True,
        "images": [base64.b64encode(cv2.imencode(".jpg", im)[1]).decode() for im in images],
        "prompt": "<|im_start|>user\n[img-0][img-1][img-2][img-3]" + prompt + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
        "options": {"temperature": 0, "num_ctx": 6144, "num_predict": 80}}).json()
    print(clip, "|", r.get("response", r), flush=True)
