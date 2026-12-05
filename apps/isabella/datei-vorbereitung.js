/* Dateien vor dem Hochladen vorbereiten (05.12.2026). Gari: «que la IA lea planos, imágenes, modelos y archivos
 * grandes del Desktop … resuélvelo todo».
 *
 * - HEIC/HEIF (iPhone-Fotos): der Browser wandelt sie in JPEG um, wenn er HEIC lesen kann (Safari). So lassen sie sich
 *   in jedem Browser ansehen und von der KI lesen. Kann er es nicht (Chrome/Edge unter Windows), bleibt das Original.
 * - IFC (Modelle): der Browser liest das Modell beim Hochladen und legt einen Modellauszug in die Metadaten der Datei
 *   (Projekt, Geschosse, Räume mit Flächen, Bauteile, Materialien). Die Engine liest nur diesen Auszug, nie das Modell;
 *   so funktioniert das auch bei Modellen mit Hunderten MB. Geometrie wird nicht ausgewertet.
 * - DWG/PLN: kein Leser; der Hinweis bittet um ein PDF (Pläne) oder IFC (Modell) daneben.
 *
 * Läuft im Browser (window.MINDS_DATEI_VORBEREITUNG) und in Node-Tests (module.exports). Kein Netzwerk.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.MINDS_DATEI_VORBEREITUNG=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  const AUSZUG_MAX=40000;
  const BAUTEILE=[["IFCWALL","Wände"],["IFCWALLSTANDARDCASE","Wände"],["IFCSLAB","Decken/Bodenplatten"],["IFCROOF","Dächer"],
    ["IFCWINDOW","Fenster"],["IFCDOOR","Türen"],["IFCCOLUMN","Stützen"],["IFCBEAM","Träger"],["IFCSTAIR","Treppen"],
    ["IFCSTAIRFLIGHT","Treppenläufe"],["IFCRAMP","Rampen"],["IFCRAILING","Geländer"],["IFCCURTAINWALL","Vorhangfassaden"],
    ["IFCCOVERING","Bekleidungen/Beläge"],["IFCFOOTING","Fundamente"],["IFCPILE","Pfähle"],["IFCPLATE","Platten"],
    ["IFCMEMBER","Stäbe/Profile"],["IFCFURNISHINGELEMENT","Möblierung"],["IFCFLOWTERMINAL","TGA-Endgeräte"],["IFCBUILDINGELEMENTPROXY","Sonstige Bauteile"]];
  const BAUTEIL=new Map(BAUTEILE);
  const FLAECHE=/^(NetFloorArea|GrossFloorArea|NetArea|GrossArea|Area|Fläche|Netto-?Grundfläche|NGF|BGF)$/i;

  /* STEP-Zeichenketten: '' → ', \X2\00FC\X0\ (UTF-16), \X4\…\X0\, \X\FC (Latin-1), \S\x (Zeichen + 128). */
  function decodeStep(s){
    return String(s).replace(/''/g,"'")
      .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi,(_,h)=>String.fromCharCode(...h.match(/.{4}/g).map(x=>parseInt(x,16))))
      .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi,(_,h)=>String.fromCodePoint(...h.match(/.{8}/g).map(x=>parseInt(x,16))))
      .replace(/\\X\\([0-9A-F]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
      .replace(/\\S\\(.)/g,(_,c)=>String.fromCharCode(c.charCodeAt(0)+128))
      .replace(/\\\\/g,"\\");
  }

  /* Argumentliste eines Eintrags: Strings, #Verweise, Zahlen, .ENUM., $, *, (Listen), TYP(Werte). */
  function parseArgs(text){
    let i=0;
    const value=()=>{
      while(text[i]===" ")i++;
      const c=text[i];
      if(c==="'"){let j=i+1,out="";for(;;){const k=text.indexOf("'",j);if(k<0){out+=text.slice(j);i=text.length;break}
        if(text[k+1]==="'"){out+=text.slice(j,k+2);j=k+2;continue}out+=text.slice(j,k);i=k+1;break}return decodeStep(out)}
      if(c==="("){i++;const list=[];while(i<text.length){while(text[i]===" ")i++;if(text[i]===")"){i++;break}
        list.push(value());while(text[i]===" ")i++;if(text[i]===",")i++}return list}
      let j=i;while(j<text.length&&!",()".includes(text[j]))j++;
      const raw=text.slice(i,j).trim();i=j;
      if(text[i]==="("&&/^[A-Z0-9_]+$/i.test(raw)){const inner=value();return {typ:raw.toUpperCase(),wert:inner}}
      if(raw==="$"||raw==="*"||raw==="")return null;
      if(raw[0]==="#")return raw;
      if(raw[0]===".")return raw;
      const n=Number(raw);return Number.isFinite(n)?n:raw;
    };
    const out=[];
    while(i<text.length){out.push(value());while(text[i]===" ")i++;if(text[i]===",")i++;else break}
    return out;
  }

  function zahl(n,stellen=2){
    return Number(n).toLocaleString("de-DE",{minimumFractionDigits:stellen,maximumFractionDigits:stellen});
  }
  const wert=v=>v&&typeof v==="object"&&!Array.isArray(v)?wert(v.wert?.[0]??v.wert):v;
  const text=v=>{const w=wert(v);return typeof w==="string"&&w[0]!=="#"&&w[0]!=="."?w.trim():""};

  /** Liest ein IFC (STEP, Teile als Strings oder async iterable) und gibt den Modellauszug als Markdown zurück. */
  async function ifcAuszug(chunks,{name="Modell.ifc"}={}){
    const kopf={},projekt={},orte={},geschosse=new Map(),raeume=new Map(),mengen=new Map(),qsets=new Map();
    const relDef=[],relAgg=[],relEnth=[],typen=new Map(),zaehler=new Map(),materialien=new Map(),fensterTyp=new Map();
    let laengenFaktor=1,zeilen=0,rest="";
    const zeile=(roh)=>{
      const s=roh.trim();if(!s)return;zeilen++;
      if(s[0]!=="#"){
        const m=/^(FILE_NAME|FILE_SCHEMA|FILE_DESCRIPTION)\s*\((.*)\)$/s.exec(s);
        if(m){const a=parseArgs(m[2]);
          if(m[1]==="FILE_NAME"){kopf.datum=text(a[1]);kopf.autor=(a[2]||[]).map(text).filter(Boolean).join(", ");
            kopf.organisation=(a[3]||[]).map(text).filter(Boolean).join(", ");kopf.programm=text(a[5])||text(a[4])}
          if(m[1]==="FILE_SCHEMA")kopf.schema=(a[0]||[]).map(text).filter(Boolean).join(", ");}
        return;
      }
      const m=/^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\((.*)\)$/s.exec(s);if(!m)return;
      const id="#"+m[1],typ=m[2].toUpperCase();
      if(BAUTEIL.has(typ)){typen.set(id,typ);zaehler.set(typ,(zaehler.get(typ)||0)+1);
        if(typ==="IFCWINDOW"||typ==="IFCDOOR"){const a=parseArgs(m[3]);const k=typ+"|"+(text(a[4])||text(a[2])||"ohne Typ");fensterTyp.set(k,(fensterTyp.get(k)||0)+1)}
        return}
      switch(typ){
        case "IFCPROJECT":{const a=parseArgs(m[3]);projekt.name=text(a[2]);projekt.lang=text(a[5]);break}
        case "IFCSITE":{const a=parseArgs(m[3]);orte.grundstueck=text(a[7])||text(a[2]);break}
        case "IFCBUILDING":{const a=parseArgs(m[3]);orte.gebaeude=text(a[7])||text(a[2]);break}
        case "IFCBUILDINGSTOREY":{const a=parseArgs(m[3]);geschosse.set(id,{name:text(a[2])||text(a[7])||"Geschoss",hoehe:typeof a[9]==="number"?a[9]:null});break}
        case "IFCSPACE":{const a=parseArgs(m[3]);raeume.set(id,{nr:text(a[2]),name:text(a[7])||text(a[3]),flaeche:null});break}
        case "IFCQUANTITYAREA":{const a=parseArgs(m[3]);const n=text(a[0]);if(FLAECHE.test(n)&&typeof a[3]==="number")mengen.set(id,{name:n,wert:a[3]});break}
        case "IFCELEMENTQUANTITY":{const a=parseArgs(m[3]);if(Array.isArray(a[5]))qsets.set(id,a[5].filter(x=>typeof x==="string"));break}
        case "IFCRELDEFINESBYPROPERTIES":{const a=parseArgs(m[3]);if(Array.isArray(a[4])&&typeof a[5]==="string")relDef.push([a[4],a[5]]);break}
        case "IFCRELAGGREGATES":{const a=parseArgs(m[3]);if(typeof a[4]==="string"&&Array.isArray(a[5]))relAgg.push([a[4],a[5]]);break}
        case "IFCRELCONTAINEDINSPATIALSTRUCTURE":{const a=parseArgs(m[3]);if(Array.isArray(a[4])&&typeof a[5]==="string")relEnth.push([a[4],a[5]]);break}
        case "IFCMATERIAL":{const a=parseArgs(m[3]);const n=text(a[0]);if(n)materialien.set(n,(materialien.get(n)||0)+1);break}
        case "IFCSIUNIT":{if(/\.LENGTHUNIT\./.test(m[3]))laengenFaktor=/\.MILLI\./.test(m[3])?0.001:/\.CENTI\./.test(m[3])?0.01:1;break}
      }
    };
    for await (const chunk of chunks){
      rest+=String(chunk);
      const teile=rest.split(/;\s*\r?\n/);rest=teile.pop();
      for(const t of teile)zeile(t);
    }
    if(rest.trim())zeile(rest.replace(/;\s*$/,""));
    if(!zeilen)throw new Error("ifc_leer");

    // Flächen der Räume aus den Mengen (NetFloorArea vor GrossFloorArea vor den übrigen).
    const rang=n=>/^Net(Floor)?Area$|Netto|NGF/i.test(n)?0:/Gross|BGF/i.test(n)?2:1;
    for(const [objekte,def] of relDef){
      const q=qsets.get(def);if(!q)continue;
      const kandidaten=q.map(x=>mengen.get(x)).filter(Boolean).sort((a,b)=>rang(a.name)-rang(b.name));
      if(!kandidaten.length)continue;
      for(const o of objekte){const r=raeume.get(o);if(r&&r.flaeche==null)r.flaeche=kandidaten[0].wert}
    }
    const raumGeschoss=new Map();
    for(const [oben,teile] of relAgg)if(geschosse.has(oben))for(const t of teile)if(raeume.has(t))raumGeschoss.set(t,oben);
    const proGeschoss=new Map();
    for(const [elemente,struktur] of relEnth){
      const g=geschosse.has(struktur)?struktur:raumGeschoss.get(struktur);if(!g)continue;
      const z=proGeschoss.get(g)||new Map();
      for(const e of elemente){const t=typen.get(e);if(t){const k=BAUTEIL.get(t);z.set(k,(z.get(k)||0)+1)}}
      proGeschoss.set(g,z);
    }

    const out=["# IFC-Modellauszug: "+name];
    const kopfZeile=[kopf.schema&&"Schema "+kopf.schema,kopf.programm&&"erstellt mit "+kopf.programm,
      kopf.datum&&"exportiert "+kopf.datum.slice(0,10),kopf.organisation&&"Organisation "+kopf.organisation].filter(Boolean).join(" · ");
    if(kopfZeile)out.push(kopfZeile);
    const ort=[projekt.name&&"Projekt: "+projekt.name+(projekt.lang&&projekt.lang!==projekt.name?" ("+projekt.lang+")":""),
      orte.grundstueck&&"Grundstück: "+orte.grundstueck,orte.gebaeude&&"Gebäude: "+orte.gebaeude].filter(Boolean).join(" · ");
    if(ort)out.push(ort);

    const gListe=[...geschosse.entries()].sort((a,b)=>(a[1].hoehe??0)-(b[1].hoehe??0));
    if(gListe.length){
      out.push("","## Geschosse");
      for(const [id,g] of gListe){
        const r=[...raumGeschoss.values()].filter(x=>x===id).length;
        const z=proGeschoss.get(id);
        const teile=[...(r?[["Räume",r]]:[]),...(z?[...z.entries()].sort((a,b)=>b[1]-a[1]):[])].map(([k,n])=>k+" "+n);
        const h=g.hoehe==null?"":" ("+(g.hoehe*laengenFaktor>=0?"+":"")+zahl(g.hoehe*laengenFaktor)+" m)";
        out.push("- "+g.name+h+(teile.length?": "+teile.join(", "):""));
      }
    }
    if(raeume.size){
      out.push("","## Räume");
      const liste=[...raeume.entries()].map(([id,r])=>({...r,g:geschosse.get(raumGeschoss.get(id))?.name||""}));
      let summe=0,mit=0;
      for(const r of liste.slice(0,400)){
        if(typeof r.flaeche==="number"){summe+=r.flaeche;mit++}
        out.push("- "+[r.g,r.nr,r.name].filter(Boolean).join(" · ")+(typeof r.flaeche==="number"?" – "+zahl(r.flaeche)+" m²":""));
      }
      if(liste.length>400)out.push("- … weitere "+(liste.length-400)+" Räume");
      if(mit)out.push("","Summe der angegebenen Raumflächen: "+zahl(summe)+" m² ("+mit+" von "+liste.length+" Räumen mit Fläche)");
    }
    const summeTeile=new Map();for(const [t,n] of zaehler){const k=BAUTEIL.get(t);summeTeile.set(k,(summeTeile.get(k)||0)+n)}
    if(summeTeile.size){
      out.push("","## Bauteile",[...summeTeile.entries()].sort((a,b)=>b[1]-a[1]).map(([k,n])=>k+" "+n).join(" · "));
      const fenster=[...fensterTyp.entries()].sort((a,b)=>b[1]-a[1]).slice(0,25);
      if(fenster.length){out.push("","Fenster- und Türtypen:");for(const [k,n] of fenster){const [t,bez]=k.split("|"),art=t==="IFCWINDOW"?"Fenster":"Tür";
        out.push("- "+(/^(fenster|tür|tuer)/i.test(bez)?bez:art+" "+bez)+": "+n)}}
    }
    if(materialien.size)out.push("","## Materialien",[...materialien.keys()].slice(0,80).join(", "));
    out.push("","Hinweis: Auszug aus dem Modell, beim Hochladen im Browser gelesen. Geometrie ist nicht ausgewertet; Flächen nur, soweit das Modell sie als Mengen mitliefert.");
    let md=out.join("\n");
    if(md.length>AUSZUG_MAX)md=md.slice(0,AUSZUG_MAX-40)+"\n… (Auszug gekürzt)";
    return md;
  }

  async function* dateiTeile(file){
    if(file.stream&&typeof TextDecoderStream!=="undefined"){
      const reader=file.stream().pipeThrough(new TextDecoderStream("utf-8")).getReader();
      for(;;){const {value,done}=await reader.read();if(done)return;yield value}
    }
    yield await file.text();
  }

  const endung=name=>String(name||"").toLowerCase().split(".").pop();

  async function heicZuJpeg(file){
    if(typeof createImageBitmap!=="function"||typeof document==="undefined")return null;
    try{
      const bild=await createImageBitmap(file);
      const lang=Math.max(bild.width,bild.height),faktor=lang>4096?4096/lang:1;
      const c=document.createElement("canvas");c.width=Math.round(bild.width*faktor);c.height=Math.round(bild.height*faktor);
      c.getContext("2d").drawImage(bild,0,0,c.width,c.height);bild.close?.();
      const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",0.9));
      if(!blob)return null;
      return new File([blob],String(file.name).replace(/\.(heic|heif)$/i,".jpg"),{type:"image/jpeg",lastModified:file.lastModified||Date.now()});
    }catch{return null}
  }

  /** Bereitet eine Datei vor. Gibt {file, metadata, hinweis} zurück; bei Fehlern bleibt die Datei unverändert. */
  async function vorbereiten(file,{status}={}){
    const e=endung(file?.name);
    if(e==="heic"||e==="heif"||/image\/hei[cf]/i.test(file?.type||"")){
      status?.("Wandle "+file.name+" in JPEG um …");
      const jpeg=await heicZuJpeg(file);
      return jpeg?{file:jpeg,metadata:{umgewandelt_aus:e}}
        :{file,metadata:{},hinweis:file.name+": dieser Browser kann HEIC nicht umwandeln; die KI liest es erst als JPEG (in Safari hochladen oder als JPEG exportieren)."};
    }
    if(e==="ifc"){
      status?.("Lese das Modell "+file.name+" …");
      try{return {file,metadata:{ifc_auszug:await ifcAuszug(dateiTeile(file),{name:file.name}),ifc_auszug_version:1}}}
      catch{return {file,metadata:{},hinweis:file.name+": das Modell konnte nicht gelesen werden."}}
    }
    if(e==="dwg"||e==="pln"||e==="pla"||e==="rvt"||e==="skp"||e==="3dm"||e==="dxf")
      return {file,metadata:{},hinweis:file.name+": diesen Dateityp liest die KI nicht – bitte die Pläne zusätzlich als PDF oder das Modell als IFC ablegen."};
    return {file,metadata:{}};
  }

  return {vorbereiten,ifcAuszug,parseArgs,decodeStep,AUSZUG_MAX};
});
