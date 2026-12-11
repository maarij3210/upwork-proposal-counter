# Upwork Real Proposal Count (Chrome extension)

Shows the exact number of proposals on an Upwork job, instead of ranges like "20 to 50".
It also shows interviewing, invites sent, unanswered invites, hires and when the client was last active.

It only reads data that Upwork already sends to your browser. It makes no extra requests and sends nothing anywhere.

## Install

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and choose this `upwork-proposal-counter` folder
4. Open any Upwork job page and reload it (F5)

A green panel appears at the top right of job pages. "(exact: N)" is also added next to Upwork's "Proposals:" line when it can be found.

After editing any file, click the reload icon on the extension's card in `chrome://extensions`, then reload the Upwork tab.

## If it says "Exact count not found"

1. On the job page press **F12** and open **Console**
2. Look for lines starting with `[Upwork Proposal Count]`
3. Type `__UPC_DEBUG()` and press Enter

Send a screenshot of that output. It shows where the data was found, or that it wasn't found anywhere.

## How it works

- `inject.js` runs inside the Upwork page. It reads the `totalApplicants` field from Upwork's API responses (fetch and XHR) and from the data embedded in the page (`__NUXT_DATA__` / `window.__NUXT__`).
- `content.js` shows the numbers in the panel and updates them when you move between jobs.
