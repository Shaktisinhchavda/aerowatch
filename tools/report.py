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
def page(n,title,caption):
    header(n)
    line(44,89,title,24,True)
    return para(44,117,caption,size=12,lead=17)
def section(y,key,body):
    line(44,y,key,15,True)
    end=para(44,y+22,body)
    assert end<=805,(key,end)
    return end+20
def callout(y,key,body):
    rect(44,y,532,76,'#e1f6ef')
    line(58,y+21,key,10,True,green)
    assert para(58,y+40,body,495,11,15)<=y+86
def photo(name,y,height):
    p.drawImage('tmp/'+name+'.png',44,860-y-height,width=532,height=height,mask='auto',preserveAspectRatio=True)

page(1,'Which moments need a second look?','AeroWatch helps a property owner review a patrol by opening the few frames that explain an event. Step from frame 41 to 42 to see the four-second threshold trigger a review. Each frame compares the current observation with the last one.')
photo('review',152,353)
callout(518,'VIDEO SUMMARY    /    RESIDENTIAL GATE','Two people are visible together as a yellow item is held near the gate, and the four-second watch rule produces alerts at 5.125 and 7.125 seconds.')
line(44,628,'Three acceptance checks',16,True)
for i,(key,body) in enumerate([
 ('Find evidence','Search by time, object or scene. Select any result to open the original frame and synchronized flight reading.'),
 ('Explain an alert','Open frame 42 in Residential gate. Check the four-second stay and compare the recommendation with the image.'),
 ('Recall earlier activity','Ask what the people were holding, then ask what happened before that. Follow the link to the earlier image.')]):
    y=659+i*47
    line(44,y,key,11,True,green);para(180,y,body,392,11,15)
p.showPage()

page(2,'From a frame to an incident','Two input paths share one timeline. The simulator uses property-local time. Recorded video uses elapsed presentation time and optional CSV telemetry.')
for i,(key,body) in enumerate([
 ('01   Capture','H.264 MP4 + optional GPS readings     /     Simulated captions + flight state'),
 ('02   Observe','YOLO tracks + visual model notes     /     Controlled caption parser'),
 ('03   Correlate','Order by timestamp, attach recent telemetry, associate objects and test rules'),
 ('04   Retrieve','Frame index, activity history, incident brief and evidence-linked answers')]):
    y=163+46*i
    rect(44,y,532,40,ink if i==2 else '#edf3f6')
    line(56,y+24,key,10,True,'#91ebcd' if i==2 else green)
    line(155,y+24,body,9.6,False,'#ffffff' if i==2 else ink)
y=section(379,'Why a browser worker','A reviewer can open a pre-indexed flight instantly or run inference on a private recording without uploading it. MP4Box extracts compressed samples. WebCodecs decodes them. A worker letterboxes frames to 640 × 384 and runs YOLOv8n for aerial footage or YOLO11n for ground cameras. A second worker can read images with SmolVLM.')
y=section(y,'What the index remembers','Each frame retains its presentation time, description, detections, boxes, scores, track IDs and telemetry, including frames without detections. The last reading expires after five seconds. A CSV gap triggers one warning. Without a CSV the app reports telemetry as unavailable. Saved flights use IndexedDB on this device.')
y=section(y,'How the rules use time','The tracker greedily pairs boxes of the same class when overlap exceeds 0.2 IoU and the gap is at most 0.5 seconds. An entry requires previous outside evidence. Dwell begins when the center is inside. Simulated caption samples use a separate 45-second continuity limit because they arrive less often.')
section(y,'Recommendations have a boundary','Rules suggest a review or pilot check. They cannot dispatch responders or control a drone. A screen rectangle can drift relative to the ground when the camera moves.')
p.showPage()

page(3,'One day of simulated observations','The 21-sample patrol spans several sorties. Accelerated replay preserves event time. A specific scenario can also be run separately to reproduce a warning.')
photo('midnight',151,293)
for i,(time,key,body) in enumerate([
 ('00:01','Gate dwell','After three observations spanning 60 seconds, check access permissions. Quiet hours run from 22:00 to 06:00.'),
 ('08:14 / 11:58','Two arrivals','The 08:14:05 caption repeats the first entry. An exit at 09:20 separates the later visit. Compare both frames with deliveries.'),
 ('13:10','Storage area','The first person observation inside restricted storage triggers a check. A subsequent standing observation adds no duplicate.'),
 ('18:39','Flight margin','The battery drops to 20% and then 10%. Review return margin, then alert the pilot to follow the landing procedure.'),
 ('21:00','Link loss','The reading expires at the next sample, six seconds later. Check the last position and verify the control link.')]):
    y=477+54*i
    line(44,y,time,10,True,green);line(135,y,key,11,True);para(247,y,body,327,10.5,14)
para(44,757,'“Blue Ford F150” is supplied by the simulated caption. Real video classifies vehicles and estimates color. A similar appearance cannot confirm a repeat visitor, owner or model.',size=11)
p.showPage()

page(4,'A missed frame can erase an alert','A hand-reviewed check sampled frames 1, 11, …, 111 from two clips. The central region contained a pedestrian in all 12 sidewalk samples and none in the 12 gate samples.')
rect(44,167,532,34,ink)
for x,t in zip([56,150,236,324,405,491],['Threshold','Hits / 12','False hits','Precision','Recall','Dwell alert']):
    line(x,189,t,10,True,'#ffffff')
for i,row in enumerate([['40%','12','0','100%','100%','10 s'],['50%','12','0','100%','100%','10 s'],['60%','11','0','100%','92%','Missed'],['70%','4','0','100%','33%','Missed']]):
    y=204+34*i
    rect(44,y,532,31,'#d9f3eb' if i==1 else '#f2f5f7')
    for x,t in zip([56,150,236,324,405,491],row):line(x,y+20,t,11,i==1)
y=section(375,'Why the sidewalk preset uses 50%','At 60% the person track broke after 8.125 seconds and restarted at 8.875 seconds. The 0.75-second gap exceeded the tracker limit. At 50% the track survived and the warning linked to frame 81. The table measures binary presence in one region. Dwell uses all 120 frames. These correlated samples cannot estimate accuracy on other sites.')
y=section(y,'Detector selection','EfficientDet Lite missed overhead cars. A general YOLO11n model returned bottle labels on one parking frame. The VisDrone model found six cars in the opening frame. This qualitative comparison informed the choice. It does not establish general superiority.')
y=section(y,'Decoder reliability and throughput','Two 720p encodings stalled near completion. Closing output frames while the decoder drained let both clips finish. Four local Chrome runs took 24.8–26.1 seconds each for 120 frames, about 4.6–4.8 frames per second including startup. Warnings appear during analysis. Playback speed can exceed analysis speed.')
section(y,'Regression checks','38 automated tests cover timing, duplicate suppression, GPS, alerts, evidence links and sample indexes. Browser tests cover six real recordings, simulation, mobile layout, invalid imports, video inference, CSV, local storage and deletion.')
p.showPage()

page(5,'What did they carry at the gate?','The detector counted people and missed the object in their hands. A visual model added detail, but its descriptions changed from one frame to the next.')
photo('story',150,235)
y=section(412,'Separate the alert from its interpretation','The watch rule fired on track duration alone. Qwen3-VL 2B described a yellow item being held in 55 of the 96 frames. Individual notes called it a package, cloth, pillows and even bananas. The brief reports the recurring color and leaves the contents open. Adjacent frames are correlated, so the count is not a probability.')
y=section(y,'Where the models disagreed','At 60% confidence, the gate and doorway detector found a person in 17 of 21 manually labeled positive snapshots and stayed clear in three empty snapshots. On the gate video, a text check flagged 14 possible disagreements between person mentions and detector boxes. Frame 3 illustrates why a reviewer should inspect both sources. These flags are prompts for inspection, not ground truth.')
y=section(y,'How a follow-up finds evidence','Ask what the people were holding. The first citation opens frame 43. Asking what happened before that moves back one second to frame 35. The agent keeps eight turns and groups observations into time windows. Save locally writes the recording, transcript and per-frame records together. Search saved recordings opens the matching source and timestamp after a reload.')
p.showPage()

page(6,'Engineering decisions and limits','The main design question was how to keep the answer verifiable when both the detector and the language model can make mistakes.')
y=section(182,'AI-assisted iteration','The initial request asked for staged delivery, tests and an interface. Codex helped implement caption parsing, alert rules, frame indexing and browser checks. The first demo only replayed captions. A request for real footage led to the worker pipeline. Both modes were retained so rare safety events can be reproduced without staging them.')
y=section(y,'Which model sees the image?','Qwen3-VL produced notes for 1,029 frames. The residential gate used separate images. The five other examples also used numbered sheets of up to twelve frames, trading detail for speed. For uploads, tracking and rules run first. The public app uses SmolVLM 2.2B for new visual notes and image checks. Its first download is about 1.45 GB.')
y=section(y,'Why the language model has limited authority','On six local prompts, Qwen3-VL 4B cited the expected frame four times and 2B did so three times. This measures citation inclusion only. Both missed a one-second lookback. The index now selects the frame and explains rule triggers. The local server uses 4B for interpretation. The Gemini integration has only been tested with mock responses.')
y=section(y,'Scaling to continuous dock operation','Ten docks at 10 fps produce 100 frames per second. At the observed browser throughput this would require roughly 22 equivalent workers before redundancy or headroom. A production trial should benchmark GPU batches, preserve per-drone ordering and measure alert latency, dropped frames and queue depth. Keep telemetry checks independent of image inference.')
y=section(y,'Next validation','Calibrate camera motion and ground zones, label day and night clips and measure false alarms per hour. Add authenticated ingestion, encrypted retention, tenant isolation and delivery acknowledgements. The current app reviews short recordings and simulated streams.')
link(44,791,'VisDrone weights','https://huggingface.co/dronefreak/visdrone-yolov8n')
link(165,791,'Qwen weights','https://ollama.com/library/qwen3-vl')
link(266,791,'Footage credits and reproducibility',repo+'#credits')
p.showPage();p.save()
doc=fitz.open('public/report.pdf')
assert len(doc)==6
for i,page in enumerate(doc):
 page.get_pixmap().save('tmp/report'+str(i)+'.png')