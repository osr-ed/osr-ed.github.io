# Application screenshots

Only publish screenshots from synthetic/demo accounts or carefully redacted screenshots. Never include student names, emails, IDs, grades, private exam questions, credentials, tokens, or other restricted information. This repository is public; images are public even if not displayed.

1. Upload a PNG, JPEG, or WebP image into `images/screenshots/<app-slug>/`.
2. Edit `gallery.json` in the repository root. Add an object to the array for that app, for example:

```json
{
  "image": "/images/screenshots/practice-quizzes/example.png",
  "title": "Adaptive practice question",
  "caption": "Explain what the reader is seeing and why it matters.",
  "alt": "Describe the important visual information."
}
```

Use unique filenames, and order entries in the array to determine their display order. Remove an entry to stop displaying an image; deleting an image from the current branch does not remove it from Git history. Add or replace images only after reviewing them for sensitive content. Empty galleries are hidden automatically. The site displays each caption beneath its screenshot and opens full-size images in a new tab.

No screenshots have been supplied yet. The initial to-do is to capture approved Practice Quizzes screenshots, then add other applications as appropriate. The static gallery can be maintained by repository edits or by asking the assistant to add approved images and captions. There is no public upload form or administrator portal.
