# Keyglass

Keyglass shows whether your current website connection uses post-quantum key exchange. It adds a toolbar badge, warns before password entry on a classical connection, and scans a list of websites into a CSV report.

![Keyglass website scanner](docs/media/scanner.png)

## Install

- [Install from Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/keyglass/bekjgccajdgkmooifnipnfdhmibknoak)
- [Install from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/keyglass)

### Install manually


| Browser | Install from this repository |
| --- | --- |
| **Chrome, Edge, Brave** | Open `chrome://extensions`, `edge://extensions`, or `brave://extensions`. Enable **Developer mode**, select **Load unpacked**, and choose the [Keyglass-Chromium-Store](Keyglass-Chromium-Store/) folder containing `manifest.json`. |
| **Desktop Firefox 153+** | Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on**, and choose [Keyglass-Firefox.zip](Keyglass-Firefox/Keyglass-Firefox.zip). This installation lasts until Firefox restarts. |

Pin Keyglass from the browser’s extensions menu and reload any pages you had open before installing it. Firefox for Android support is unverified.

## Check a connection

| Badge | What it means |
| --- | --- |
| 🟢 **PQ** | The browser observed a recognized hybrid post-quantum key-exchange group. |
| 🟡 **TLS** | The browser observed a classical key-exchange group. Keyglass shows a warning when you focus a standard password field. |
| ⚪ **?** | The browser could not verify the group. Click **Reload and check** in the popup to retry. |

The badge describes the connection your browser observed. Negotiation can vary with the browser, network, and server. Even a phishing site can use post-quantum TLS.

Turn on **Strict mode** in the popup or scanner settings to lock standard password fields on classical and unverified connections. **Allow once** unlocks the current field until you leave it or reload. Browser autofill and some custom login widgets may operate outside this protection. Chromium may briefly show a debugging banner while Keyglass reads the browser’s connection details.

![Keyglass strict-mode warning with the Allow once button](docs/media/strict-mode.png)

## Scan and export

1. Open **Website scanner** from the Keyglass popup.
2. Paste one hostname or URL per line, or select **Import .txt**.
3. Select **Run scan**. Click a status card to filter the results.
4. Select **Export CSV** to save the report. Use **Open results file** to reopen it offline.

<details>
<summary>Watch the scanner filter results</summary>

![Scanner filtering the report by post-quantum, classical, and unverified status](docs/media/scanner-filters.png)

</details>

## Privacy

Keyglass never reads password values and has no analytics or accounts. The scanner sends an HTTPS `HEAD` request to each entered origin without cookies or a referrer, and it does not follow redirects. Each target can see the request and the network address it comes from. Lists and reports stay in the scanner tab unless you export them. The strict-mode preference is saved locally.

## Source and builds

- [Chromium extension files](Keyglass-Chromium-Store/) and [store submission ZIP](Keyglass-Chromium-Store/Keyglass-Chromium-Store.zip)
- [Firefox extension files](Keyglass-Firefox/) and [Firefox source archive](Keyglass-Firefox/Keyglass-Firefox-Source.zip)
- [Firefox build instructions](Keyglass-Firefox/Keyglass-Firefox-Source/README.md). From the extracted source directory, run `python build.py` to generate the packages.

