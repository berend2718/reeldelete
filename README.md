# Rustig

Eigen iPhone-app die instagram.com toont zonder Reels en Ontdekken, met de feed op Volgend, 15 seconden wachttijd en een daglimiet.

- `Rustig/InstagramView.swift`: het browservenster.
- `Rustig/rustig-instagram.user.js`: alle filters en instellingen. Pas minuten en wachttijd bovenin dit bestand aan.
- `.github/workflows/build.yml`: bouwt op GitHub een niet-ondertekend `Rustig.ipa`, start de app ter controle in de iPhone-simulator en zet het bestand bij Releases.

Zelf bouwen kan met Xcode 16 of nieuwer: open `Rustig.xcodeproj`, kies je Apple-account bij Signing & Capabilities en druk op Run.
Met een gratis Apple-account verloopt de app na 7 dagen.
