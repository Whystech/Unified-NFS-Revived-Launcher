# Website compatibility notes

Public entry pages and referenced bootstrap code were checked on 2026-12-21.
The table records observed API references, not claims about which backend
holds a site's saves or assets. No game assets were downloaded for these
checks. A successful response is not a gameplay test.

| Catalogue entry | Launch and evidence |
| --- | --- |
| [Underground 2](https://nfsu2.xyz/) | Root is the Revived game UI. Bootstrap references WebGPU, SharedArrayBuffer, service workers, local storage and an origin directory. |
| [II Special Edition](https://nfs2se.xyz/) | Root serves its play menu. Bootstrap references WebGL2, SharedArrayBuffer, service workers, local storage and an origin directory. |
| [III: Hot Pursuit](https://nfs3.xyz/) | Root serves its play menu. Its own bootstrap references WebGL2, SharedArrayBuffer, service workers, local storage and an origin directory. |
| [High Stakes](https://nfs4.xyz/) | Root serves its play menu. Its own bootstrap references WebGL2, SharedArrayBuffer, service workers, local storage and an origin directory. |
| [Carbon](https://nfscrb.xyz/) | Root lets the site choose a versioned play route. References WebGPU, WebGL2, Cache Storage, IndexedDB and local storage. The launcher does not pin an internal release path. |
| [Revived](https://nfsrevived.com/) | The hub links Underground 2 and [Most Wanted](https://nfsrevived.com/mw/). The card can open the hub or Most Wanted on the original origin. The Most Wanted bootstrap references WebGPU, an origin directory and SharedArrayBuffer. |
| [Undercover](https://nfsuc.fyi/) | Root has the initial interface and links to `/play`. Its startup code references WebGPU, local storage and an origin directory. Starting at the root preserves its setup flow. |
| [Underground](https://nfsu.yurasm.com/) | Root serves the game menu. Bootstrap references WebGPU, SharedArrayBuffer, service workers, local storage and an origin directory. |
| [ProStreet](https://nfsps.fyi/) | Root links to `/play`, references WebGPU and performs its own setup. Startup code also references local storage and an origin directory. |
| [Hot Pursuit 2](https://nfshp2.fyi/) | Root serves the game's UI. Bootstrap references WebGPU, SharedArrayBuffer and local storage. |
| [UPU](https://nfsupu.online/) | DNS resolution failed during the check. The supplied URL and catalogue entry are retained; title and site behavior are unverified. |
