// What foci says about the same windows for different goals (chapter 02).
// One letter per window: w = work, b = beside it, x = pulls away. The app's classifier
// is held against this file (crates/foci-core/tests/site.rs), so the page cannot show
// what the app does not do.
window.FociGoals = {
  "windows": [
    { "app": "winword", "title": "Biology essay.docx - Word", "name": "Biology essay.docx", "place": "Word" },
    { "site": "youtube.com", "title": "Photosynthesis, explained - YouTube", "name": "Photosynthesis, explained", "place": "YouTube" },
    { "site": "youtube.com", "title": "Try not to laugh - YouTube", "name": "Try not to laugh", "place": "YouTube" },
    { "app": "code", "title": "login.ts - web - Visual Studio Code", "name": "login.ts", "place": "VS Code" },
    { "site": "github.com", "title": "Fix login redirect - Pull request - GitHub", "name": "Fix login redirect", "place": "GitHub" },
    { "site": "mail.google.com", "title": "Inbox (3) - Gmail", "name": "Inbox (3)", "place": "Gmail" },
    { "app": "slack", "title": "#general - Slack", "name": "#general", "place": "Slack" },
    { "app": "figma", "title": "Spring poster - Figma", "name": "Spring poster", "place": "Figma" },
    { "site": "booking.com", "title": "Hotels in Lisbon - Booking.com", "name": "Hotels in Lisbon", "place": "Booking.com" },
    { "site": "instagram.com", "title": "Instagram", "name": "Your feed", "place": "Instagram" },
    { "site": "reddit.com", "title": "r/funny - Reddit", "name": "r/funny", "place": "Reddit" },
    { "app": "steam", "title": "Steam", "name": "Library", "place": "Steam" }
  ],
  "goals": [
    { "goal": "Write the biology essay", "says": "wwxbbbbbxxxx", "note": "The lesson is work. The other video, on the same site, is not." },
    { "goal": "Fix the login bug", "says": "bbxwwbbbxxxx", "note": "Word would be fine for a bug report. Your biology essay in it is not this goal." },
    { "goal": "Answer my inbox", "says": "bbxbbwwbxxxx", "note": "Mail and chat are the work now. For the other goals they were beside it." },
    { "goal": "Book the trip to Lisbon", "says": "bbxbbwbbwxxx", "note": "Hotels pull you away from everything else. Here they are the point." }
  ]
};
