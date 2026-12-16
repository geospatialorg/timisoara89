"""Registrul surselor: cercetare/date/surse.csv (canonic) -> cercetare/00-registru-surse.md.
Utilizare: python3 scripts/genereaza_registru_surse.py cercetare/date/surse.csv cercetare/00-registru-surse.md [--init]"""
import csv, sys
out_csv, out_md = sys.argv[1], sys.argv[2]
H = ["id","sectiune","autor","titlu","an","tip","url_sau_locatie","acces","licenta","stare","folosita_la","raport"]
R = []
def a(*x): R.append(dict(zip(H, x)))
# A. locale
a("S001","A","Romeo Bălan","Victimele revoluției: Timișoara 1989 (Ed. Memorialul Revoluției, ISBN 978-606-92950-6-9)","2011","carte","Victimele-Revolutiei.pdf","local","© autor/editură","utilizată","registrul victimelor pe zone și zile; incinerați; victime după 22 dec.","04")
a("S002","A","Emil Constantinescu","Păcatul originar, sacrificiul fondator: Revoluția din decembrie '89 așa cum a fost, vol. I (Ed. Minerva)","2009","carte","CONSTANTINESCU_..._2009.pdf","local","© autor","utilizată","cronologie cu ore; dispozitive; vîrste și profesii","05")
a("S003","A","Emil Constantinescu","Revoluția de la Timișoara","","carte/extras","87420446-Revolutia-de-La-Timisoara.pdf","local","© autor","utilizată","cronologie","05")
a("S004","A","Parchetul ÎCCJ – Secția Parchetelor Militare","Rechizitoriul în Dosarul Revoluției, cap. III Timișoara","2019","document judiciar","rechizitoriu_revolutie.pdf","local","document public","utilizată","comandă, unități, cadru juridic","05")
a("S005","A","necunoscut (de precizat)","Unitățile militare ale MApN care au participat la represiune în Timișoara","","listă","Unitatile-militare-ale-MApN-...pdf","local","de precizat","utilizată","unități, comandanți, efective, TAB-uri, tancuri, zone","05")
a("S006","A","Q Group Proiect + Balthasar H","Traseul Revoluției din 1989 în Timișoara (prezentare concurs)","2022","proiect urbanistic","TIMISOARA_prezentare C_15-12-2022_.pdf","local","© autori","consultată","cele 9 zone de memorial","")
a("S007","A","Marius Mioc","Revoluția de la Timișoara și falsificatorii istoriei revoluției (Ed. Sedona)","1999","carte","bibliotecă (citată în GIS-ul existent)","bibliotecă","© autor","citată indirect","cazul familiei Bărbat","")
a("S008","A","de completat","Fotografii locale: 17-decembrie, tunuri de apă la CJ PCR, 20 decembrie CJ, demonstranți","1989","foto","fotografii/","local","de clarificat","consultată","referință vizuală","")
a("S009","A","autorul proiectului","Foaia Google „Revoluție Timișoara 1989”","2025","date de lucru","Google Drive","privat","—","de verificat","","")
a("S010","A","OpenStreetMap contributors","OpenStreetMap","2026","date geo","openstreetmap.org","liber","ODbL","planificată","amprente clădiri, străzi (filtrate la 1989)","02")
# B. surse indicate
a("S101","B","Asociația Comunitatea GIS din Timișoara","reMIND MAPPING ’89 (hartă, 163 interviuri video, 48 mărturii BCUT, 437 arestări pe 93 locații, 171 puncte foto)","","aplicație web/GeoJSON","https://www.gistm.ro/revolutie/","liber (vizualizare)","toate drepturile rezervate; contact@gistm.ro","utilizată (metadate)","mărturii geolocalizate, arestări, puncte foto","01")
a("S102","B","BCUT – Colecția de istorie orală (coord. Smaranda Vultur)","Interviuri de istorie orală, 1997 (via reMIND MAPPING ’89)","1997","istorie orală","https://www.gistm.ro/revolutie/","liber (extrase)","© BCUT","consultată","48 de mărturii cu coordonate","01")
a("S103","B","Primăria Timișoara (proiect PNRR)","Traseul Revoluției – tm89tour (9 zone, 95 foto, 57 video, cronologie)","2024","site/GraphQL","https://tm89tour.primariatm.ro/","liber","© Primăria / arhivele citate","utilizată (metadate)","zone, legende foto, bilanțuri pe zone","01")
a("S104","B","Nicu Dărăștean","Timișoara beyond time (album de acuarele, 100 pagini scanate)","2016/2022","album ilustrat","https://www.aerotim.ro/index.php/timisoara-beyond-time/","liber (vizualizare)","© autor","consultată","referință fațade (NU sînt aerofotografii)","01")
a("S105","B","Asociația Memorialul Revoluției","Monumente Timișoara (16 monumente)","","site","https://memorialulrevolutiei.ro/monumente-timisoara/","liber","© Memorial","utilizată","monumente geolocalizate","01")
a("S106","B","Asociația Memorialul Revoluției – Centrul de cercetare","Fotografii (77, dintre care 21 Timișoara) + biblioteca media (2.390 fișiere: declarații, buletine)","","arhivă web","https://cercetare-memorialulrevolutiei1989.ro/fotografii/","liber (rezoluție mică)","© Memorial","utilizată (index)","fotografii, declarații de martori","01")
a("S107","B","Radio Europa Liberă România","Articol cu 10 fotografii color Fortepan „Album 40”","2024","articol","https://romania.rferl.org/a/33246967.html","liber","foto CC BY-SA (Fortepan)","utilizată (metadate)","fotografii de după 22 dec.","01")
# C. hărți
a("S201","C","DTM „Gen. Div. C. Barozzi”","Harta topografică 1:25 000, ed. 1991, foile L-34-079-C-b, C-d, D-a, D-c (GeoTIFF Stereo 70)","1991","hartă topografică","https://api.europeana.eu/record/v2/search.json?wskey=api2demo&query=%22L-34-079%22","liber (Europeana/Culturalia)","CC BY-SA 4.0","de descărcat (verificată foaia C-b)","baza 2D a orașului din 1989; validarea clădirilor","02")
a("S202","C","Primăria Timișoara","Nomenclatorul stradal (HCL 722/2022), coloana „Denumire veche” + acte de redenumire 1990–1993","2022","act administrativ","cercetare/date/surse/Nomenclator-stradal-Timisoara-HCL-722_2022.pdf","liber","document public","utilizată","toponimie_1989_azi.csv (219 rînduri)","02")
a("S203","C","Colecția Mihai Opriș / Asociația PRIN BANAT","CMO-25 „Hartă Timișoara anul 1980”","1980","plan oraș","https://heritageoftimisoara.ro/ro/arhiva/colectia-mihai-opris/imagine/24","doar vizualizare","toate drepturile rezervate","de obținut (rezoluție mare)","toponimie 1980","02")
a("S204","C","USGS EROS","Imagini satelitare declasificate KH-9 Hexagon / KH-7 / Corona (1960–1984)","1971–1984","imagine satelitară","https://earthexplorer.usgs.gov","liber, cu cont","domeniu public","de obținut (cont USGS)","validarea clădirilor existente","02")
a("S205","C","Statul Major General URSS","Plan sovietic Тимишоара 1:10 000 (2 foi), ediție necunoscută","?","plan oraș","Land Info / East View (comercial)","contra cost","comercial","de obținut","clădiri, toponimie","02")
a("S206","C","IPROTIM","Planul cadastral/topografic al Timișoarei 1:2 000","1978–1980","plan cadastral","Primăria / OCPI Timiș / SJAN Timiș","cerere","de clarificat","de obținut","amprente clădiri pentru 3D","02")
a("S207","C","ANCPI / OCPI Timiș","Aerofotograme anii '60–'80","","aerofotogramă","cerere oficială","cerere","de clarificat","de obținut","validare clădiri","02")
a("S208","C","CIA","Urban Information and Town Map of Timisoara (CIA-RDP80T00246A056000230001-4)","1960","raport/hartă","https://www.cia.gov/readingroom/node/1613565","liber (blochează roboții)","domeniu public","de descărcat manual","context, instalații","02")
a("S209","C","Hungaricana / OSZK","Planuri istorice 1913 (1:10 000) și 1931 (1:14 000)","1913, 1931","plan oraș","https://maps.hungaricana.hu/en/HTITerkeptar/36092","liber","vizualizare","consultată","țesutul vechi","02")
a("S210","C","Biblioteca Județeană Timiș, anticariate","Ghiduri Sport-Turism/Meridiane/ONT cu plan anexat (1970–1989)","1970–1989","plan turistic","BJT / Okazii / Vinted","bibliotecă/cumpărare","—","de obținut","toponimie de epocă","02")
# D. victime etc. (rezumat; detalii în 03)
a("S301","D","Marius Mioc","Mucenicii revoluției timișorene (blog)","2013/2015","listă nominală","https://mariusmioc.wordpress.com/2013/12/17/mucenicii-revolutiei-timisorene/","liber","© autor","utilizată","victime_surse_online.csv","03")
a("S302","D","Marius Mioc","Revoluția din Timișoara așa cum a fost (ediție web, cap. 68–69)","c. 2000","carte web","http://web.archive.org/web/20120330200317/http://www.timisoara.com/newmioc/69.htm","liber (Wayback)","© autor","utilizată","raniti_surse_online.csv; statistici","03")
a("S303","D","Richard Andrew Hall","Arhiva „Timisoara 17 decembrie” + teza (1996), cap. 5","2010","blog/teză","https://romanianrevolutionofdecember1989.com/2010/12/17/timisoara-17-decembrie/","liber","© autor","consultată","15–17 dec.","03")
a("S304","D","Wikipedia RO","Victime ale Revoluției Române de la 1989","2026","enciclopedie","https://ro.wikipedia.org/wiki/Victime_ale_Revoluției_Române_de_la_1989","liber","CC BY-SA","utilizată","comparație vîrste","03")
a("S305","D","Wikipedia RO","Operațiunea Trandafirul","2026","enciclopedie","https://ro.wikipedia.org/wiki/Operațiunea_Trandafirul","liber","CC BY-SA","utilizată","lista celor 43 incinerați","03")
a("S306","D","Jurnalul Național / HotNews","Operațiunea „Trandafirul” – dispariția morților Timișoarei","2004","presă","https://hotnews.ro/operatiunea-trandafirul-disparitia-mortilor-timisoarei-832864","liber","©","consultată","incinerații","03")
a("S310","D","Valentin Marin (IRRD)","Martirii Revoluției în date statistice","2010","statistică","irrd.ro (403)","inaccesibilă","©","inaccesibilă","—","03")
a("S312","D","Monitorul Oficial / SSRML","Decrete de atribuire a titlurilor (Legea 341/2004)","","act normativ","monitoruloficial.ro","de căutat","public","de obținut","lista oficială","03")
a("S320","D","Asociația Memorialul Revoluției","Cronologia evenimentelor 15–25 decembrie 1989 (PDF zilnice, minut cu minut, cu trimiteri la dosare)","","cronologie","https://memorialulrevolutiei.ro/timisoara/","liber","© Memorial","parțial utilizată — de extras integral","ore exacte, vehicule, unități","03")
a("S321","D","Asociația Memorialul Revoluției","Buletinul Memorial 1989, nr. 1–20","","periodic","memorialulrevolutiei.ro","liber","© Memorial","consultată","studii, mărturii","03")
a("S322","D","Asociația Memorialul Revoluției","Studiul despre forțele MI / Procesul de la Timișoara","","studiu","memorialulrevolutiei.ro","liber","© Memorial","utilizată","uniforme, organigramă","03")
a("S326","D","Miodrag Milin","Studii și volume despre Timișoara 1989","2010–2011","studii/cărți","Studia Philologia / bibliotecă","parțial liber","©","consultată / de obținut","cronologie","03")
a("S328","D","Titus Suciu","Reportaj cu sufletul la gură","1990","carte","bibliotecă","bibliotecă","©","de obținut","cronologie, mărturii","03")
a("S329","D","Lucian-Vasile Szabo","Volum 2014 (gratuit online)","2014","carte","vezi raport 03","liber","©","de obținut","cronologie","03")
a("S330","D","CPADCR (Comisia Tismăneanu)","Raport final, capitolul despre Revoluție","2006","raport","online","liber","public","consultată","context","03")
a("S340","D","Diverse (Memorial, Radio Timișoara, Europa Liberă, OSA, TVR, documentare)","Arhive de mărturii audio-video","","audio/video","vezi raport 03 §3","parțial / la cerere","©","consultată / de obținut","mărturii","03")
a("S360","D","Urbán Tamás / Fortepan","Fotografii Timișoara, decembrie 1989 (58 pe Wikimedia Commons): T-55 la Operă, TAB în Piața Libertății, blindate pe Calea Aradului","1989","foto","https://commons.wikimedia.org (categoria Fortepan Urbán Tamás)","liber","CC BY-SA 3.0","utilizabilă imediat","vehicule, cordoane, fațade, fotografii fantomă","03")
a("S361","D","Fortepan","Album 40 (fotografii color anonime)","1989","foto","fortepan.hu","liber","CC BY-SA 3.0","consultată","după 22 dec.","03")
a("S362","D","Constantin Duma (Agerpres)","Fotografii Timișoara 1989","1989","foto","Agerpres / reMIND MAPPING","comercial","toate drepturile rezervate","de clarificat","referință","03")
a("S363","D","Cătălin Regea, Laszlo Turak, Dobrivoie Kerpenisan","Fotografii Timișoara 1989","1989","foto","vezi raport 03 §4","de clarificat","toate drepturile rezervate","de clarificat","referință","03")
a("S380","D","NOAA NCEI","Global Summary of the Day + ISD orar, stația 15247 Timișoara","1989","date meteo","https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/1989/15247099999.csv","liber","domeniu public","utilizată","meteo_timisoara_15247_16-22dec1989_orar.csv","03")
a("S382","D","calcul propriu (algoritm NOAA)","Răsărit/apus/crepuscul 16–22 dec. 1989","","calcul","—","—","—","utilizată","lumina scenelor (apus 16:51)","03")
import os
if os.path.exists(out_csv) and "--init" not in sys.argv:
    # CSV-ul e sursa canonica: lista de mai sus serveste doar la initializare (--init)
    R=list(csv.DictReader(open(out_csv,encoding="utf-8")))
else:
    with open(out_csv,"w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,H); w.writeheader(); w.writerows(R)
T={"A":"A. Surse locale (deja în proiect)","B":"B. Surse online indicate de tine — `01-surse-indicate.md`","C":"C. Hărți istorice, imagini, toponimie — `02-harti-istorice-toponimie.md`","D":"D. Victime, cronologii, mărturii, fotografii, forțe, meteo — `03-victime-marturii-foto-forte.md` (listă completă S301–S382 acolo, §8)","F":"F. Clădiri iconice: dimensiuni, fotografii, istoric — `06-cladiri-iconice.md`"}
L=["# Registrul surselor consultate și utilizate","",
"Versiune lizibilă a fișierului canonic `cercetare/date/surse.csv` (generat din același script; editează CSV-ul, nu acest fișier).","",
"Fiecare sursă are un identificator `S###`, folosit în cîmpul `surse` al datelor. Stare: **utilizată** (date extrase) · **consultată** (citită, fără date extrase) · **de obținut** (identificată, încă neaccesată) · **inaccesibilă** (am încercat, n-a mers) · **de clarificat** (drepturi).",""]
for s in sorted({r["sectiune"] for r in R} - {"E"}):
    L+=["## "+T.get(s, s),"","| ID | Autor | Titlu | An | Acces / licență | Stare | Folosită la |","|---|---|---|---|---|---|---|"]
    for r in R:
        if r["sectiune"]==s:
            t=r["titlu"]; u=r["url_sau_locatie"]
            if u.startswith("http"): t=f"[{t}]({u})"
            elif u: t=f"{t} (`{u}`)" if "/" in u or "." in u else f"{t} — {u}"
            L.append(f"| {r['id']} | {r['autor']} | {t} | {r['an']} | {r['acces']}; {r['licenta']} | {r['stare']} | {r['folosita_la']} |")
    L.append("")
L+=["## E. De obținut manual (de tine)","",
"| Ce | De unde | De ce contează |","|---|---|---|",
"| Foile DTM 1:25 000 ed. 1991 (C-b, C-d, D-a, D-c) | Europeana/Culturalia — descărcare liberă, ~22 MB | baza 2D a orașului din 1989 (pot descărca eu, la cererea ta) |",
"| Imagini KH-9 Hexagon 1971–1984 | USGS EarthExplorer — cont gratuit, procedura în raportul 02 §2.1 | dovada vizuală a clădirilor existente |",
"| Căutarea Fortepan „Temesvár 1989”, donator Urbán Tamás, Album 040 | fortepan.hu — interogarea automată a fost blocată de permisiunile sesiunii | ID-uri foto pentru atribuire și plasare |",
"| CMO-25 (1980) la rezoluție mare | Asociația PRIN BANAT / Heritage of Timișoara | toponimia din 1980 |",
"| Planul IPROTIM 1:2 000 (1978–80), aerofotograme | Primăria (Legea 544/2001), OCPI Timiș, ANCPI, SJAN Timiș | amprente exacte pentru 3D |",
"| Plan sovietic 1:10 000 | Land Info / East View (contra cost) | clădiri și toponimie |",
"| PDF CIA 1960 | cia.gov (blochează accesul automat) | context |",
"| Statistica IRRD (V. Marin) | irrd.ro (403) / copia Google Drive | totaluri oficiale |",
"| Permisiuni video/foto/mărturii | GISTM (contact@gistm.ro), BCUT, Memorialul Revoluției, Primăria, Agerpres/Mediafax/TVR | utilizarea în aplicație |",
"| Ghiduri turistice cu plan (1970–89); Suciu, Milin, Szabo | BJT „Sorin Titel”, anticariate | cronologie, toponimie |",""]
open(out_md,"w",encoding="utf-8").write("\n".join(L))
print(len(R),"surse")
