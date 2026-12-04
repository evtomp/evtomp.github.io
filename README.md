# מחשבון משכנתא · Mortgage calculator

A simple Hebrew (RTL) mortgage calculator, live at **https://www.utnet.info**.

The whole site is one static `index.html` with inline CSS and JavaScript, so there's no build step and no dependencies. GitHub Pages serves it from the `main` branch, and `CNAME` points the custom domain at it.

## Features

- Mix of up to 6 tracks: Prime, fixed unlinked (קל״צ), fixed CPI-linked (ק״צ), variable every 5 years linked / unlinked (מ״צ / מל״צ)
- Term in years or months: the two fields stay in sync, and terms that aren't whole years (e.g. 270 months) work
- Repayment methods: Spitzer (equal payments), equal principal (קרן שווה), bullet (בוליט)
- Expected annual CPI for linked tracks; the balance is indexed monthly
- Summary: first and highest monthly payment (to the agora), total interest, total CPI linkage, total repaid, cost per ₪1 borrowed
- Chart of the average monthly payment by year, split into principal, interest and linkage
- Paying co-borrower (לווה משלם): give a percentage of the payment to a second person and see what each person pays, in the summary, the chart tooltip, the amortization table and the CSV
- Amortization table, yearly or monthly, for the whole mix or a single track, with CSV export
- "העתקת הנתונים" button: copies the mix, the summary, the borrower split and the average monthly payment per year as plain text
- Inputs are saved only in the visitor's browser (`localStorage`) and are never sent anywhere
- Anonymous view counter ([GoatCounter](https://www.goatcounter.com), site code `utn`): one request per page view with the page path, title, referrer and screen size. No third-party script, no cookies, and only on the live site

## How the numbers are calculated

The schedule follows the rounding Israeli banks use:

- monthly rate = nominal annual rate ÷ 12, with a full month of interest in every period (the term counts from the first payment);
- the Spitzer payment is rounded **up** to the next agora and stays fixed; on CPI-linked tracks it moves with the index;
- each month's interest is rounded to the nearest agora, and principal repaid = payment − interest;
- the last payment clears the remaining balance, so it is slightly lower.

Rates are assumed to stay the same for the whole term, including on prime and variable tracks. Insurance (life and property) and fees are not included. The results are an estimate, not financial advice.

## Running and deploying

- **Locally:** open `index.html` in a browser.
- **Deploy:** commit to `main` and run `git push origin main`. GitHub Pages publishes it within a minute or two.
