on run argv
    if (count of argv) is not 2 then error "usage: render_docx_with_pages.applescript INPUT.docx OUTPUT.pdf"
    set inputPath to item 1 of argv
    set outputPath to item 2 of argv
    with timeout of 180 seconds
        tell application "Pages"
            activate
            set openedDocument to open POSIX file inputPath
            delay 4
            export openedDocument to POSIX file outputPath as PDF
            close openedDocument saving no
        end tell
    end timeout
end run
