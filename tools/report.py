"""Rebuild after npm run e2e creates tmp/screen.png. Requires reportlab and pymupdf."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import fitz
from pathlib import Path
for name,file in [('Body','segoeui.ttf'),('Bold','segoeuib.ttf')]:
    pdfmetrics.registerFont(TTFont(name,'C:/Windows/Fonts/'+file))
p=Canvas('public/report.pdf',pagesize=(620,860))
p.setTitle('AeroWatch | Drone Security Analyst')
p.setAuthor('Shaktisinh Chavda')
ink='#162532'; green='#106655'; gray='#465c6b'
url='https://shaktisinhchavda.github.io/aerowatch/'
repo='https://github.com/Shaktisinhchavda/aerowatch'
def line(x,y,text,size=11,b=False,color=ink):
    p.setFillColor(HexColor(color))
    p.setFont('Bold' if b else 'Body',size)
    p.drawString(x,860-y,text)
def para(x,y,text,width=532,size=11.5,lead=16):
    for s in simpleSplit(text,'Body',size,width):
        line(x,y,s,size,color=gray)
        y+=lead
    return y
def rect(x,y,w,h,c):
    p.setFillColor(HexColor(c));p.roundRect(x,860-y-h,w,h,7,fill=1,stroke=0)
def link(x,y,label,href):
    line(x,y,label,10,True,green)
    p.linkURL(href,(x,858-y,x+pdfmetrics.stringWidth(label,'Bold',10),872-y),relative=0)
def header(n):
    line(44,42,'AEROWATCH     /     DRONE SECURITY ANALYST',10,True,green)
    line(469,42,'PROJECT REPORT     0'+str(n),9,True,gray)
    p.setStrokeColor(HexColor('#d6e2e2'));p.line(44,53,576,53)
    link(44,831,'Open live analyst',url);link(164,831,'View source and tests',repo)
    line(416,831,'Shaktisinh Chavda   /   21 Dec 2026',9,False,gray)
header(1)
line(44,86,'What needs a second look?',26,True)
para(44,111,'A property owner can review a short flight without watching every second. AeroWatch connects each alert to the original video, the detector’s confidence and the flight readings available at that moment.')
p.drawImage('tmp/screen.png',44,860-159-354,width=532,height=354,mask='auto',preserveAspectRatio=True)
rect(44,524,532,69,'#e5f5f0')
line(58,543,'ONE-SENTENCE VIDEO SUMMARY',9,True,green)
para(58,562,'The aerial view shows parked cars as the drone rotates over the lot, producing two zone alerts and one low-battery warning from the simulated telemetry.',501,11,15)
line(44,624,'Three checks for a reviewer',16,True)
def row(y,key,text):
    line(44,y,key,11,True,green)
    end=para(166,y,text,410,11,15)
    return end
row(650,'Review an alert','Select the first zone alert. At 00:05, frame 121 shows car #3 after five seconds inside the rectangle. Camera movement alone can produce a crossing.')
row(700,'Check a count','Ask “When were the most cars visible?” The index points to seven detections in frame 212. They are simultaneous predictions, not seven arrivals.')
row(749,'Try your footage','Choose New analysis, select a short H.264 MP4 and optionally add the CSV. Mark a watch zone, inspect the frame index and export the findings.')
link(44,795,'Sample footage by Sergey Rudakov on Pexels', 'https://www.pexels.com/video/aerial-footage-of-a-parking-lot-5957716/')
p.showPage()
header(2)
line(44,86,'How the analyst works',26,True)
rect(44,108,532,44,ink)
line(59,135,'H.264 + CSV    ›    Decode    ›    Detect    ›    Track    ›    Apply rules    ›    Review evidence',11,True,'#a8eed6')
line(44,182,'Why the model runs on the device',16,True)
y=para(44,205,'A Web Worker uses MP4Box and WebCodecs to decode each frame. YOLOv8n trained on VisDrone runs in ONNX Runtime Web. The app retains the source timestamp, box, class, score and optional color estimate. Empty frames stay searchable. Saving a flight stores the clip and index in browser-local IndexedDB. No video upload or reviewer account is required.')
line(44,y+14,'When the agent raises a warning',16,True)
y=para(44,y+36,'The tracker links overlapping same-class boxes for gaps up to 0.5 seconds. A timer starts when the center enters the watch zone. The agent alerts once per stay. It uses the latest CSV reading up to five seconds old, flagging airborne battery at or below 20% or altitude above the 100 m review threshold. The sample telemetry is synthetic.')
line(44,y+14,'An LLM with a constrained role',16,True)
y=para(44,y+36,'During testing, a free-form response invented an airport destination. The final design lets optional Qwen2.5-0.5B-Instruct choose only an approved lookup. The app computes answers and frame links directly from the index. The summary uses detector statistics and rule counts. Reviewers can skip the 786 MB language model download.')
line(44,y+15,'What was tested',16,True)
y=row(y+39,'13 tests','Checks cover overlap, timing, telemetry gaps, repeated warnings, search and evidence links. The reference index has 503 frames. Its alerts resolve to frames 121, 216 and 385.')
y=row(y+10,'Browser test','Chrome processed a second real MP4 with 16 frames. The test verified CSV telemetry, local save, reload and deletion, plus seeking, filters and mobile layout on the reference clip.')
y=row(y+10,'Model check','General detectors missed overhead cars. VisDrone found six in the first frame. Brief van and truck predictions still require review. This is a spot check without labeled ground truth.')
line(44,y+11,'Before continuous dock operation',15,True)
y=para(44,y+32,'Add a live stream adapter, camera stabilization, surveyed zones and authenticated notifications. Measure missed events and false alarms on labeled day and night recordings before relying on alerts. The browser prototype processes recorded clips up to two minutes.',532,11,15)
print('Content ends',y)
link(44,796,'Detector model card','https://huggingface.co/dronefreak/visdrone-yolov8n')
link(179,796,'Qwen model card','https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct')
link(308,796,'Second clip by Altaf Shah on Pexels','https://www.pexels.com/video/an-aerial-view-of-a-parking-lot-with-cars-9222237/')
p.showPage();p.save()
doc=fitz.open('public/report.pdf')
assert len(doc)==2
for i,page in enumerate(doc):
    page.get_pixmap().save('tmp/report'+str(i)+'.png')
