# Sinan Financial Tracker

Sinan Financial Tracker is a browser-only personal finance Progressive Web App (PWA). Record income, expenses, budgets, and savings goals, then view them as clear charts — online or offline. All information stays in your browser's local storage and is never sent to a server or database.

Live app: https://codewithsinan.github.io/sinan-finance-tracker/

## Install as an App (PWA)

- **Android (Chrome):** Open the live link, then tap **Install app** in the top bar (or menu **⋮ → Install app / Add to Home screen**).
- **iPhone / iPad (Safari):** Open the live link, tap the **Share** button, then choose **Add to Home Screen**.
- **Desktop (Chrome / Edge):** Open the live link, click **Install app** in the top bar (or the install icon in the address bar).

## Use it

1. Open [Sinan Financial Tracker](https://codewithsinan.github.io/sinan-finance-tracker/) (or the installed app).
2. On the **Dashboard**, enter the date, transaction type, category, description, and amount.
3. Set category budgets and savings goals in **Budget & Goals**.
4. Open **Monthly Report**, select a month, then choose **Download monthly PDF**. In the print screen, choose **Save as PDF**.
5. Use **Export backup** and **Import backup** on the **Monthly Report** page to save or restore your data as a JSON file.

## Hosting

This repository is hosted on GitHub Pages at `https://codewithsinan.github.io/sinan-finance-tracker/`.

GitHub Pages sites are public. This app stores transaction data in the browser (`localStorage`), so never upload actual financial records to the repository.

## Important

- The current date changes automatically as time moves forward. Existing 2026 entries remain available in 2027 and can be filtered or included in a monthly PDF report at any time.
- Clearing browser data or switching devices means local records will not appear automatically. Export a JSON backup regularly to avoid losing data.
