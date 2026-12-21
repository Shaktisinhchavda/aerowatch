from ultralytics.nn.tasks import DetectionModel
from safetensors.torch import load_file
import torch
from pathlib import Path
import urllib.request
import onnx

# Export a fixed-shape FP32 graph with raw, pre-NMS box probabilities.
Path('tmp').mkdir(exist_ok=True)
path = Path('tmp/vis.safetensors')
if not path.exists():
    urllib.request.urlretrieve('https://huggingface.co/dronefreak/visdrone-yolov8n/resolve/main/model.safetensors',path)
model=DetectionModel('yolov8n.yaml',nc=11,verbose=False)
model.load_state_dict(load_file(path))
model.eval().fuse()
head=model.model[-1]
head.export=True
head.format='onnx'
x=torch.zeros(1,3,384,640)
with torch.no_grad():
    print(model(x).shape)
    torch.onnx.export(model,x,'public/vis.onnx',input_names=['images'],output_names=['boxes'],opset_version=17,dynamo=False)
onnx.checker.check_model('public/vis.onnx')
