// Exporta cada SVG de brand/logo para .ai e PDF vetorial pelo Adobe Illustrator.
// Uso (PowerShell): $ai = New-Object -ComObject Illustrator.Application; $ai.DoJavaScript("ONLY=null;" + [IO.File]::ReadAllText("brand/scripts/illustrator_export.jsx"))
var src = Folder("C:/Users/lucas/beltflow/brand/logo");
var outAi = "C:/Users/lucas/beltflow/brand/exports/ai/";
var outPdf = "C:/Users/lucas/beltflow/brand/exports/pdf/";
var only = $.global.ONLY || null;
var files = src.getFiles("*.svg");
var log = [];
app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
for (var i = 0; i < files.length; i++) {
  var f = files[i];
  var base = decodeURI(f.name).replace(/\.svg$/i, "");
  if (only && base !== only) continue;
  if (base.indexOf("pattern") >= 0) continue;
  try {
    var doc = app.open(f);
    var ai = new IllustratorSaveOptions(); ai.compatibility = Compatibility.ILLUSTRATOR24; ai.pdfCompatible = true;
    doc.saveAs(File(outAi + base + ".ai"), ai);
    var pdf = new PDFSaveOptions(); pdf.compatibility = PDFCompatibility.ACROBAT7; pdf.preserveEditability = false;
    doc.saveAs(File(outPdf + base + ".pdf"), pdf);
    doc.close(SaveOptions.DONOTSAVECHANGES);
    log.push("ok " + base);
  } catch (e) { log.push("ERR " + base + ": " + e); }
}
log.join("\n");
