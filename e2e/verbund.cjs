// Verbund (MT-38 to MT-42) with two separate browser profiles against `npm run build` + `npm run preview`
// (port 5178): node e2e/verbund.cjs [out-dir]. No relay needed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const URL0 = 'http://localhost:5178/';
const out = process.argv[2] || '.tmp/e2e/verbund';
fs.mkdirSync(out, { recursive: true });
let fails = 0,
  checks = 0;
const check = (ok, what) => {
  checks++;
  if (!ok) fails++;
  console.log((ok ? 'OK   ' : 'FAIL ') + what);
};
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (name) => {
    const ctx = await browser.newContext({
      viewport: { width: 320, height: 700 },
      deviceScaleFactor: 3,
      acceptDownloads: true,
    });
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${name}: ${m.text()}`);
    });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('dialog', (d) => d.accept());
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    return { ctx, page, requests };
  };
  const goto = async (p, node) => {
    await p.page.goto(URL0);
    await p.page.evaluate((n) => localStorage.setItem('ze-seite', n), node);
    await p.page.goto(URL0);
  };
  const A = await mk('sozius');
  const B = await mk('mitarbeiter');

  // Sozius: set up
  await goto(A, 'verbund/verbund');
  await A.page.getByRole('button', { name: 'Als Sozius-Gerät einrichten' }).click();
  await A.page.getByText('Sozius-Gerät „Sozius-Gerät“').waitFor();
  check(true, 'Sozius device set up');
  await A.page.getByLabel('Name des neuen Mitarbeiters').fill('Erika Muster');
  await A.page.getByRole('button', { name: 'Mitarbeiter anlegen' }).click();
  await A.page.getByText('Erika Muster (0 Geräte)').waitFor();
  await A.page.getByRole('button', { name: 'Einladung erstellen' }).click();
  const link = await A.page.getByLabel('Einladung als Text').inputValue();
  check(
    link.startsWith('http://localhost:5178/#join='),
    'invitation link: ' + link.slice(0, 40) + '… (' + link.length + ' chars)',
  );
  check(
    await A.page.getByRole('img', { name: 'QR-Code der Einladung' }).isVisible(),
    'invitation QR shown',
  );
  await A.page.screenshot({ path: out + '/a-einladung.png', fullPage: true });
  await A.page
    .getByRole('img', { name: 'QR-Code der Einladung' })
    .screenshot({ path: out + '/qr-einladung.png' });
  fs.writeFileSync(out + '/link.txt', link);

  // employee: opens the link
  await B.page.goto(URL0);
  await B.page.goto(link);
  await B.page.getByRole('heading', { name: 'Verbund' }).waitFor();
  const prefilled = await B.page.getByLabel(/Einladungslink oder -text/).inputValue();
  check(
    prefilled === new URL(link).hash,
    'link opens the group page with the invitation filled in',
  );
  check(!B.page.url().includes('#join='), 'invitation removed from the address');
  await B.page.getByLabel(/Name dieses Geräts \(z/).fill('Telefon Erika');
  await B.page.getByRole('button', { name: 'Einladung annehmen' }).click();
  const reply = await B.page.getByLabel('Antwort als Text').inputValue();
  const codeB = await B.page
    .getByLabel(/^Prüfcode /)
    .first()
    .getAttribute('aria-label');
  check(reply.length > 100, 'answer shown (' + reply.length + ' chars)');
  await B.page.screenshot({ path: out + '/b-antwort.png', fullPage: true });
  await B.page
    .getByRole('img', { name: 'QR-Code der Antwort' })
    .screenshot({ path: out + '/qr-antwort.png' });
  fs.writeFileSync(out + '/reply.txt', reply);

  // Sozius: answer
  await A.page.getByLabel('Antworttext des neuen Geräts').fill(reply);
  await A.page.getByRole('button', { name: 'Antwort prüfen' }).click();
  const codeA = await A.page
    .getByLabel(/^Prüfcode /)
    .first()
    .getAttribute('aria-label');
  check(
    codeA === codeB && /\d{4}( \d{4}){7}/.test(codeA),
    'same pair code on both devices: ' + codeA,
  );
  await A.page.getByRole('button', { name: /Gerät aufnehmen/ }).click();
  await A.page.getByRole('cell', { name: 'Telefon Erika' }).waitFor();
  check(true, 'device listed for the employee');

  // second answer to the used invitation
  const C = await mk('zweites');
  await C.page.goto(URL0);
  await C.page.goto(link);
  await C.page.getByRole('button', { name: 'Einladung annehmen' }).click();
  const reply2 = await C.page.getByLabel('Antwort als Text').inputValue();
  await A.page.getByLabel('Antworttext des neuen Geräts').fill(reply2);
  await A.page.getByRole('button', { name: 'Antwort prüfen' }).click();
  const alert1 = await A.page.getByRole('alert').first().textContent();
  check(
    /schon benutzt/.test(alert1),
    'second answer to a used invitation refused: ' + alert1.slice(0, 60),
  );
  await A.page.getByRole('button', { name: 'Gelesen' }).click();

  // employee confirms, records a day, sends
  await B.page.getByRole('button', { name: 'Prüfcode stimmt überein' }).click();
  await goto(B, 'erfassen/stempeln');
  await B.page.getByRole('button', { name: /Kommen/ }).click();
  await B.page.waitForTimeout(300);
  await B.page.getByRole('button', { name: /Gehen/ }).click();
  await B.page.waitForTimeout(300);
  await goto(B, 'verbund/verbund');
  const dl = B.page.waitForEvent('download');
  await B.page.getByRole('button', { name: 'Datei für den Sozius erstellen' }).click();
  const download = await dl;
  const file = out + '/' + download.suggestedFilename();
  await download.saveAs(file);
  check(
    /^uebertragung-\d{4}-\d{2}-\d{2}\.zeiterfassung\.json$/.test(download.suggestedFilename()),
    'transfer file ' + download.suggestedFilename(),
  );
  const text = fs.readFileSync(file, 'utf8');
  check(
    !text.includes('Telefon') && !text.includes('startMin'),
    'file content is encrypted (no names, no times in clear)',
  );
  await B.page.screenshot({ path: out + '/b-senden.png', fullPage: true });

  // Sozius reads it in
  await goto(A, 'verbund/uebersicht');
  await A.page.getByLabel('Übertragungsdatei wählen').setInputFiles(file);
  const st = await A.page.getByRole('status').first().textContent();
  check(/Eingelesen: Datei Nr\. 1/.test(st), 'read in: ' + st);
  const dayRows = await A.page.locator('table').nth(1).locator('tbody tr').allTextContents();
  check(
    dayRows.length === 1 && /läuft/.test(dayRows[0]),
    'one (still running) day shown for the employee: ' + dayRows.join(' / '),
  );
  await A.page.screenshot({ path: out + '/a-uebersicht.png', fullPage: true });
  await A.page.getByLabel('Übertragungsdatei wählen').setInputFiles(file);
  const st2 = await A.page.getByRole('status').first().textContent();
  check(/schon eingelesen/.test(st2), 'repeat changes nothing: ' + st2.slice(0, 50));

  // employee view: no overview
  await goto(B, 'verbund/uebersicht');
  await B.page.getByRole('heading', { name: 'Übersicht' }).waitFor();
  check(
    await B.page.getByText('Die Übersicht gibt es nur auf einem Sozius-Gerät.').isVisible(),
    'employee sees no overview',
  );
  await B.page.screenshot({ path: out + '/b-uebersicht.png' });

  // block and read again
  await goto(A, 'verbund/verbund');
  await A.page.getByRole('button', { name: 'Sperren' }).click();
  await A.page.getByText(/gesperrt am/).waitFor();
  await goto(A, 'verbund/uebersicht');
  await A.page.getByLabel('Übertragungsdatei wählen').setInputFiles(file);
  const alert2 = await A.page.getByRole('alert').first().textContent();
  check(/gesperrten Gerät/.test(alert2), 'blocked device refused: ' + alert2.slice(0, 50));
  check(
    await A.page.getByText('(1 gesperrt)').isVisible(),
    'overview marks the blocked device, data stays',
  );

  // reload keeps everything
  await A.page.reload();
  await A.page.getByRole('heading', { name: 'Übersicht' }).waitFor();
  check(
    await A.page.getByRole('button', { name: 'Erika Muster' }).isVisible(),
    'Sozius state survives a reload',
  );

  const foreign = [A, B, C].flatMap((p) => p.requests).filter((u) => !u.startsWith(URL0));
  check(foreign.length === 0, 'no request leaves the page: ' + foreign.length);
  check(
    errors.length === 0,
    'no console errors or CSP violations' + (errors.length ? ': ' + errors.join(' | ') : ''),
  );
  console.log(`${checks - fails}/${checks} checks passed`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
