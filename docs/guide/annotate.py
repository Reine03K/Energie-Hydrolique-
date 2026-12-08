# Draws numbered markers on the guide screenshots (img/*.png -> img/annot/*.png).
import os, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'img'); DST = os.path.join(SRC, 'annot')
os.makedirs(DST, exist_ok=True)
RED = (255, 45, 85)
F = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 26)

A = {
  '01-centrale': [(175,5,500,50),(525,5,935,50),(1366,8,1426,42),(12,65,316,765),(330,62,1004,96),(668,568,890,602),(1140,65,1428,585),(10,800,1430,892)],
  '02-vue-usine': [(611,62,670,96),(330,420,1190,700)],
  '03-turbine-fiche': [(948,106,1412,144),(20,225,930,725),(738,122,920,155),(18,730,918,805),(958,250,1418,377),(958,395,1418,632),(1207,60,1426,94)],
  '04-turbine-calculs': [(996,178,1424,206),(996,208,1418,248),(996,250,1300,270),(996,274,1418,318)],
  '05-turbine-remplacer': [(960,215,1418,274),(1314,284,1410,315),(964,372,1126,442),(1136,372,1302,404)],
  '06-turbine-structure': [(958,368,1418,548),(958,560,1418,614),(958,664,1418,812),(744,632,804,732)],
  '09-demarrage-depart': [(1121,160,1322,200),(1121,207,1286,239),(1121,276,1420,467),(28,758,1072,819),(0,840,1100,898),(1121,538,1420,707)],
  '12-demarrage-synchro': [(28,72,500,140),(1121,276,1420,467),(490,758,600,819),(722,758,840,819)],
  '14-simulation': [(16,138,284,407),(328,408,1412,444),(1128,66,1420,398),(318,463,1422,727),(318,738,1422,832),(16,510,300,577)],
  '15-comparer': [(22,178,770,742),(528,372,568,410),(815,179,989,212),(815,220,1418,332)],
}

def badge(d, x, y, n):
    r = 19
    d.ellipse((x - r, y - r, x + r, y + r), fill=RED, outline=(255, 255, 255), width=3)
    d.text((x, y + 1), str(n), font=F, fill=(255, 255, 255), anchor='mm')

for name, boxes in A.items():
    im = Image.open(os.path.join(SRC, name + '.png')).convert('RGB')
    d = ImageDraw.Draw(im)
    for i, (x0, y0, x1, y1) in enumerate(boxes, 1):
        d.rectangle((x0, y0, x1, y1), outline=RED, width=4)
    for i, (x0, y0, x1, y1) in enumerate(boxes, 1):
        bx = min(max(x0, 22), im.width - 22); by = min(max(y0, 22), im.height - 22)
        badge(d, bx, by, i)
    im.save(os.path.join(DST, name + '.png'))
print('ok', len(A))
