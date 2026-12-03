# Opens the Office cost Excel files in Microsoft Excel (COM, hidden, READ-ONLY), refreshes the master's PivotTable and
# prints what Excel reads back. Never saves. Quits only the Excel process it started (an Excel the owner has open is
# left alone). Run from the repo root after scripts/office-cost-build.ts:
#
#     pwsh -NoProfile -File scripts/lib/office-cost/excel-check.ps1

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$before = @(Get-Process EXCEL -ErrorAction SilentlyContinue | ForEach-Object Id)
$xl = New-Object -ComObject Excel.Application
# The process behind THIS instance, from its window handle (not "the newest EXCEL.EXE")
Add-Type -Namespace Win32 -Name Proc -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);'
[uint32]$mine = 0
[void][Win32.Proc]::GetWindowThreadProcessId([System.IntPtr]$xl.Hwnd, [ref]$mine)
"Excel started: process $mine (already running before: $($before -join ', '))"
if ($before -contains $mine) { throw "COM attached to an Excel that was already running; stopping" }
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.AskToUpdateLinks = $false

# Excel rejects calls while it is busy (the master refreshes its PivotTable on open): wait until it answers.
function Wait-Ready {
    for ($i = 0; $i -lt 120; $i++) {
        try { if ($xl.Ready) { return } } catch { }
        Start-Sleep -Milliseconds 500
    }
    throw 'Excel stayed busy for 60 s'
}

function Open-Book($rel) {
    $p = Join-Path $root $rel
    # Open(FileName, UpdateLinks, ReadOnly)
    $wb = $xl.Workbooks.Open($p, 0, $true)
    Wait-Ready
    Write-Host "== $rel (caption: $($wb.Windows.Item(1).Caption))"
    return $wb
}

try {
    foreach ($rel in @(
            'public\samples\office-cost\office-cost-revision-OF03-2026-11.xlsx',
            'public\samples\office-cost\office-cost-revision-OF03-2026-11-filled.xlsx',
            'public\samples\office-cost\office-cost-revision-OF07-2026-11-errors.xlsx')) {
        $wb = Open-Book $rel
        $ws = $wb.Worksheets.Item('Revision')
        $lo = $ws.ListObjects.Item(1)
        "  table $($lo.Name) $($lo.Range.Address(0,0)), rows $($lo.ListRows.Count); protected $($ws.ProtectContents); layout $($ws.Range('H1').Value2) (column H hidden $($ws.Columns.Item(8).Hidden)); name LayoutVersion = $($wb.Names.Item('LayoutVersion').RefersTo)"
        "  B2 $($ws.Range('B2').Value2), B3 $($ws.Range('B3').Value2), B4 '$($ws.Range('B4').Value2)'; A8 locked $($ws.Range('A8').Locked), D8 locked $($ws.Range('D8').Locked), E8 locked $($ws.Range('E8').Locked); E8 validation type $($ws.Range('E8').Validation.Type) (1 = whole number), formula $($ws.Range('E8').Validation.Formula1)"
        "  E19 '$($ws.Range('E19').Value2)', E47 '$($ws.Range('E47').Value2)'; sheets: $(($wb.Worksheets | ForEach-Object Name) -join ', ')"
        $wb.Close($false)
    }

    foreach ($rel in @('public\samples\office-cost\office-cost-master-2026-10.xlsx', 'data\office-cost\templates\office-cost-master-template.xlsx')) {
        $wb = Open-Book $rel
        $ws = $wb.Worksheets.Item('Pivot')
        $n = $ws.PivotTables().Count
        "  sheets: $(($wb.Worksheets | ForEach-Object Name) -join ', '); PivotTables on Pivot: $n"
        if ($n -ge 1) {
            $pt = $ws.PivotTables(1)
            "  refresh on open: $($pt.PivotCache().RefreshOnFileOpen); source: $($pt.SourceData)"
            [void]$pt.RefreshTable()
            Wait-Ready
            $range = $pt.TableRange1
            if (-not $range) { "  after refresh: $($pt.Name) has no body (empty source table)" }
            else {
            "  after refresh: $($pt.Name) at $($range.Address(0,0)); rows $($pt.RowFields().Count) ($($pt.RowFields(1).Name)), columns $($pt.ColumnFields().Count) ($($pt.ColumnFields(1).Name)), page $($pt.PageFields(1).Name) = $($pt.PageFields(1).CurrentPage.Name), data $($pt.DataFields(1).Name)"
            $pf = $pt.RowFields(1)
            "  row items: $((1..$pf.PivotItems().Count | ForEach-Object { $pf.PivotItems($_).Name }) -join ' ')"
            $gt = $range.Cells.Item($range.Rows.Count, $range.Columns.Count).Value2
            "  grand total (All): $gt"
            if ($rel -like '*2026-10*') {
                "  OF05 x IT accessories: $($pt.GetPivotData('diff_value', 'office_id', 'OF05', 'category', 'IT accessories').Value2)"
                "  OF03 total: $($pt.GetPivotData('diff_value', 'office_id', 'OF03').Value2)"
                $pt.PivotFields('status').CurrentPage = 'shortage'
                Wait-Ready
                $range = $pt.TableRange1
                "  grand total (status = shortage): $($range.Cells.Item($range.Rows.Count, $range.Columns.Count).Value2)"
            }
            }
        }
        $s = $wb.Worksheets.Item('Summary')
        $xl.CalculateFull()
        foreach ($r in 2..21) {
            $a = $s.Range("A$r").Value2
            if ($a) { "  Summary $a = $($s.Range("B$r").Value2)" }
        }
        "  Registry rows: $($wb.Worksheets.Item('Registry').ListObjects.Item(1).ListRows.Count); Exceptions rows: $($wb.Worksheets.Item('Exceptions').ListObjects.Item(1).ListRows.Count); Submissions rows: $($wb.Worksheets.Item('Submissions').ListObjects.Item(1).ListRows.Count)"
        $wb.Close($false)
    }
}
finally {
    $xl.Quit()
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    for ($i = 0; $i -lt 20 -and (Get-Process -Id $mine -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
    if ($mine -and $before -notcontains $mine) {
        Get-Process -Id $mine -ErrorAction SilentlyContinue | Stop-Process -Force
        Wait-Process -Id $mine -Timeout 15 -ErrorAction SilentlyContinue
    }
    "Excel processes left: $(@(Get-Process EXCEL -ErrorAction SilentlyContinue | ForEach-Object Id) -join ', ') (before: $($before -join ', '))"
}
