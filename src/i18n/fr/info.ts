/**
 * French for the info bar widgets' names and forms (src/info/: clock, weather, markets…). Words the
 * whole dashboard shares (Label, Password…) stay in core.ts.
 */
export const info: Record<string, string> = {
  // ---------- Widgets ----------
  "Greeting & clock": "Salutation et horloge",
  "Clock & world clocks": "Horloge et fuseaux du monde",
  "Services up / down": "Services en ligne / hors ligne",
  "Finance this month": "Finances du mois",
  Weather: "Météo",
  "Host resources": "Ressources de l’hôte",
  "Remote host (Glances)": "Hôte distant (Glances)",
  "Prometheus stats": "Statistiques Prometheus",
  Markets: "Marchés",
  "Exchange rates": "Taux de change",

  // ---------- Their settings ----------
  "Your name": "Votre nom",
  "Shown as “Good morning, …”": "Affiché ainsi : « Bonjour, … »",
  "12-hour clock": "Horloge sur 12 heures",
  "Time zone": "Fuseau horaire",
  "Europe/Paris (default: browser)": "Europe/Paris (par défaut : celui du navigateur)",
  "Other time zones": "Autres fuseaux horaires",
  "Label=Zone, or just the zone. Comma separated.": "Libellé=Fuseau, ou seulement le fuseau. Séparés par des virgules.",
  "Show seconds": "Afficher les secondes",
  "Any of: spent, income, net, balance, budgets.": "Au choix : spent, income, net, balance, budgets.",
  "EUR (default: the finance currency)": "EUR (par défaut : la devise des finances)",
  "Place name": "Nom du lieu",
  Latitude: "Latitude",
  Longitude: "Longitude",
  Units: "Unités",
  Disks: "Disques",
  "Mount points, comma separated.": "Points de montage, séparés par des virgules.",
  "Glances URL": "URL de Glances",
  "API version": "Version de l’API",
  Queries: "Requêtes",
  "format, decimals, suffix, warn and error work as in the Prometheus service widget.":
    "format, decimals, suffix, warn et error fonctionnent comme dans le widget de service Prometheus.",
  "Username (basic auth)": "Nom d’utilisateur (authentification basique)",
  "Bearer token": "Jeton Bearer",
  Headers: "En-têtes",
  "Stocks / indices": "Actions / indices",
  "Yahoo Finance symbols.": "Symboles Yahoo Finance.",
  Crypto: "Cryptomonnaies",
  "CoinGecko coin ids.": "Identifiants de cryptomonnaies CoinGecko.",
  "Crypto currency": "Devise des cryptomonnaies",
  "Base currency": "Devise de base",
  Currencies: "Devises",
};
