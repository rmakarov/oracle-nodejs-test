$sourceDir = "..\schema\oracle"
$outputDir = "..\schema\mysql"

# Создаем папку для MySQL, если её нет
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null

# Ищем все SQL файлы
$files = Get-ChildItem -Path $sourceDir -Filter "*.sql"

if ($files.Count -eq 0) {
    Write-Host "No .sql files found in $sourceDir"
    exit
}

# Обрабатываем каждый файл
foreach ($file in $files) {
    $inputFile = $file.FullName
    $outputFile = Join-Path $outputDir $file.Name
    
    Write-Host "Processing: $($file.Name)" -ForegroundColor Cyan
    node "oracle-to-mysql-converter.js" $inputFile $outputFile
}

Write-Host "Conversion finished!" -ForegroundColor Green