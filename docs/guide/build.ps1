# Builds guide.docx and guide.pdf from guide.html with Microsoft Word (images embedded).
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$html = Join-Path $here 'guide.html'
$docx = Join-Path $here 'Guide-simulateur-hydro-pas-a-pas.docx'
$pdf  = Join-Path $here 'Guide-simulateur-hydro-pas-a-pas.pdf'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
  $doc = $word.Documents.Open($html, $false, $true)
  $doc.ActiveWindow.View.Type = 3   # print layout
  foreach ($s in @($doc.InlineShapes)) {
    if ($s.LinkFormat -ne $null) { $s.LinkFormat.SavePictureWithDocument = $true; $s.LinkFormat.BreakLink() }
  }
  foreach ($f in @($doc.Fields)) { if ($f.Type -eq 67) { $f.Unlink() } }   # INCLUDEPICTURE
  foreach ($s in @($doc.InlineShapes)) { $s.ScaleHeight = 100; $s.ScaleWidth = 100; $s.LockAspectRatio = -1; $s.Width = 470; $s.Range.ParagraphFormat.KeepWithNext = -1; $s.Range.ParagraphFormat.Alignment = 1 }
  foreach ($t in @($doc.Tables)) {
    $t.Range.ParagraphFormat.SpaceBefore = 0; $t.Range.ParagraphFormat.SpaceAfter = 0
    $t.Range.ParagraphFormat.LineSpacingRule = 0
    $t.TopPadding = 2; $t.BottomPadding = 2
    $t.Rows.AllowBreakAcrossPages = 0
  }
  $n = 0; $prevHead = $false
  foreach ($p in @($doc.Paragraphs)) {
    $lvl = $p.OutlineLevel
    if ($lvl -eq 2) { $n++; if ($n -gt 1) { $p.PageBreakBefore = -1 } }
    if ($lvl -eq 2 -or $lvl -eq 3) { $p.KeepWithNext = -1; $prevHead = $true }
    elseif ($prevHead) { $p.KeepWithNext = -1; $prevHead = $false }
  }
  $ps = $doc.PageSetup
  $ps.PaperSize = 7                 # A4
  $ps.TopMargin = 56; $ps.BottomMargin = 56; $ps.LeftMargin = 54; $ps.RightMargin = 54
  # footer page numbers
  $ft = $doc.Sections(1).Footers(1)
  $ft.PageNumbers.Add(2) | Out-Null
  $doc.SaveAs2([string]$docx, 16)
  $doc.ExportAsFixedFormat([string]$pdf, 17)
  $doc.Close(0)
  "ok"
} finally { $word.Quit() }

