# מחשבון משכנתא · Mortgage calculator

A simple mortgage calculator in Hebrew (RTL) and English, live at **https://www.utnet.info** (English: **https://www.utnet.info/?lang=en**).

The site is one static `index.html` with inline CSS and JavaScript, so there's no build step and no dependencies. Two files are loaded only when someone downloads a PDF: `pdf.js` and the font in `fonts/`. GitHub Pages serves it from the `main` branch, and `CNAME` points the custom domain at it.

## Features

- Mix of up to 6 tracks: Prime, fixed unlinked (קל״צ), fixed CPI-linked (ק״צ), variable CPI-linked every 5 years (מ״צ), variable unlinked every 1.5, 2, 3 or 5 years (מל״צ)
- Term in years or months: the two fields stay in sync, and terms that aren't whole years (e.g. 270 months) work
- Repayment methods: Spitzer (equal payments), equal principal (קרן שווה), bullet (בוליט)
- Expected annual CPI for linked tracks; the balance is indexed monthly
- Summary: first and highest monthly payment (to the agora), total interest, total CPI linkage, total repaid, cost per ₪1 borrowed
- Chart of the average monthly payment by year, split into principal, interest and linkage
- Paying co-borrower (לווה משלם): give a percentage of the payment to a second person and see what each person pays, in the summary, the chart tooltip, the amortization table and the CSV
- Amortization table, yearly or monthly, for the whole mix or a single track, with CSV export
- "העתקת הנתונים" button: copies the mix, the summary, the borrower split and the average monthly payment per year as plain text
- "מה אם?" tab (`#whatif`): starts from the mix on the first tab, without changing it, and lets you try:
  - a prime rate change from a chosen month;
  - a new rate for מ״צ / מל״צ tracks from each track's first reset (month 19, 25, 37 or 61, by its period);
  - a different yearly CPI;
  - an early repayment, either shortening the term or lowering the payment.

  It compares the scenario with today in tiles, a table and per track, and draws a line chart of the monthly payment or remaining balance.
- "השוואת הצעות" tab (`#compare`): compares two offers for the same mix. Both use the tracks, amounts, terms, methods and CPI from the first tab, which it doesn't change. Each offer has:
  - a name you can edit, e.g. the bank's;
  - its own rate on every track, starting from the first tab's rates (a button copies them again);
  - optional one-off costs (file opening, appraisal), added to the total cost.

  It shows how much the cheaper offer saves over the whole term and the difference in the first payment. A table compares the weighted average rate, first and highest payment, interest, linkage, total repaid and cost per ₪1, and names the lower offer on each row. A per-track table shows where the gap comes from, and a line chart shows the monthly payment or the amount paid so far.
- "הדפסה" (Print) button on every tab: opens the browser's print window, where the open tab can be printed or saved as a PDF. The page has its own print layout:
  - light colours even in dark mode, and a line with the tab name, the date and the site address;
  - the results without the input forms (the summary already lists every track), and on "מה אם?" only the changes that are on;
  - charts drawn for the paper's width, tables in full with their header on every page, and a caption saying which schedule is shown;
  - the suggested file name is the calculator's name, the tab's name and the date. Ctrl+P gives the same result.
- "הורדת PDF" (Download PDF) button on every tab: makes the PDF in the page and downloads it, without the print window. It shows the same print layout, with real text that can be selected, copied and searched, and vector charts.
  - `pdf.js` writes the PDF itself, with no libraries. It lays the tab out in a hidden frame the width of an A4 page, with the print styles and the PDF's font, and draws each character where the browser put it, so Hebrew, English and the tables come out as laid out.
  - The font is Noto Sans Hebrew Regular, cut down to Hebrew, Latin and the symbols the site uses (about 19 KB, SIL Open Font License, see `fonts/OFL.txt`). Bold text is drawn thicker. ▲ ▼ ← → are drawn as shapes.
  - Pages break between rows, cards and lines, never through them. A table that continues gets its header again, and every page has its number.
  - A PDF takes about a tenth of a second. The module and the font are fetched on the first download only.
- "שיתוף קישור" (Share link) button on every tab: makes a link with everything entered on the three tabs (the mix, the "מה אם?" scenario and the two offers) that opens on the same tab, e.g. to send to a partner or an advisor.
  - On a phone it opens the system's share sheet (WhatsApp, mail…); on a computer it copies the link.
  - The inputs are inside the link, after `#s=`: a part of the address that browsers never send to the server. Anyone who has the link can see them.
  - Opening a link loads its inputs in place of the ones saved in that browser, through the same checks as saved inputs. A notice says so, and if saved inputs were replaced, a button brings them back. The address then goes back to the plain one, so a reload doesn't load the link again.
  - Whatever is still at its default (an untouched scenario, offers at the Calculator's rates) is left out of the link: about 200 characters for a simple mix, about 470 with everything filled in.
- English version: the English / עברית button in the header switches the whole page, including direction, number format, the copied text and the CSV, without losing the inputs or the open tab.
  - Hebrew is the default; the choice is remembered in the browser.
  - `?lang=en` or `?lang=he` in the address opens the page in that language.
  - Track names keep the Hebrew term, e.g. "Fixed, unlinked (Kalatz)".
  - The Hebrew text lives in the HTML; the English is in the `EN` dictionary and in `T(hebrew, english)` calls in the script.
- Inputs are saved only in the visitor's browser (`localStorage`) and are never sent anywhere. A share link carries them after `#`, which browsers don't send to the server either.
- Anonymous view counter ([GoatCounter](https://www.goatcounter.com), site code `utn`): one request per page view with the page path, title, referrer and screen size. No third-party script, no cookies, and only on the live site

## Search engines

- One address per language: `https://www.utnet.info/` (Hebrew, the default) and `https://www.utnet.info/?lang=en` (English). The `<head>` lists both as alternates (`hreflang`), and so does `sitemap.xml`, which `robots.txt` points to.
- The canonical link is added by the script, because one file serves both languages: it names the address of the language shown, without other parameters (such as campaign tags).
- The language switch in the header is a real link (`?lang=en` / `?lang=he`), so search engines can follow it. A plain click still switches in place, keeping the inputs and the open tab; Ctrl/⌘-click opens the other language in a new tab.
- A short text on the Calculator tab, "מהו מחשבון משכנתא?", says what a mortgage calculator is, how to use it and that the results can be downloaded as a PDF. It's for readers and search engines, so it isn't printed.
- Each tab has its own browser title. Search engines ignore the `#tab` part of the address, so they index the Calculator's title and description, which are in the HTML itself.

## How the numbers are calculated

The schedule follows the rounding Israeli banks use:

- monthly rate = nominal annual rate ÷ 12, with a full month of interest in every period (the term counts from the first payment);
- the Spitzer payment is rounded **up** to the next agora and stays fixed; on CPI-linked tracks it moves with the index;
- each month's interest is rounded to the nearest agora, and principal repaid = payment − interest;
- the last payment clears the remaining balance, so it is slightly lower.

On the first tab, rates are assumed to stay the same for the whole term, including on prime and variable tracks.

On the "מה אם?" tab:
- when a rate changes, the remaining balance is re-amortized over the remaining months, as banks do;
- an early repayment is paid right after that month's payment.

On the "השוואת הצעות" tab, each offer is the same schedule as on the first tab with that offer's rates, and the rates are assumed to stay the same for the whole term. The weighted average rate weighs each track's rate by its amount.

Insurance (life and property), fees and early-repayment fees are not included, apart from the one-off costs you can enter on the "השוואת הצעות" tab. The results are an estimate, not financial advice.
