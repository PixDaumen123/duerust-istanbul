/* Dürüst Istanbul – recherchierte Inhalte (Stand November 2026).
   Recherchierte Orte stammen aus mehreren Reiseführern und Bewertungsseiten 2026.
   Sie sind NICHT von Touristen der App geprüft, bis Bewertungen vorliegen. */
window.DUERUST_DATA = {
  categories: [
    "Bars & Rooftops", "Shisha (Nargile)", "Essen & Trinken", "Café & Tee",
    "Basar & Souvenirs", "Gewürze & Süßes", "Teppich & Leder", "Schmuck",
    "Hamam & Friseur", "Taxi & Transfer", "Sonstiges"
  ],
  districts: [
    "Sultanahmet", "Eminönü", "Beyazıt / Großer Basar", "Karaköy", "Galata / Beyoğlu",
    "Taksim", "Beşiktaş", "Ortaköy", "Balat", "Üsküdar", "Kadıköy", "Anderes Viertel"
  ],

  /* Recherchierte Orte. level: 1 = günstig, 2 = mittel, 3 = gehoben, 4 = sehr teuer */
  places: [
    { id: "red-corlulu", cat: "Shisha (Nargile)", dist: "Beyazıt / Großer Basar",
      name: "Çorlulu Ali Paşa Medresesi (Nargile-Hof)",
      addr: "Yeniçeriler Cad., im Innenhof der Medrese, nahe Großer Basar",
      descr: "Historischer osmanischer Innenhof, in dem seit Generationen Wasserpfeife geraucht wird. Viele Einheimische, Tee wird nachgereicht.",
      level: 1, tip: "Laut Berichten etwa halb so teuer wie Shisha-Cafés in Sultanahmet. Englisch wird wenig gesprochen: Preis vorher erfragen.",
      src: "https://de.museumpass.istanbul/best-hookah-in-sultanahmet/" },
    { id: "red-erenler", cat: "Shisha (Nargile)", dist: "Beyazıt / Großer Basar",
      name: "Erenler Nargile ve Çay Bahçesi",
      addr: "Beyazıt, wenige Schritte vom Großen Basar",
      descr: "Traditioneller Tee- und Nargile-Garten, beliebt bei Studenten und Einheimischen.",
      level: 1, tip: "Gut für einen Abend nach dem Basar. Shisha wird nur draußen geraucht.",
      src: "https://www.yelp.com/search?cflt=hookah_bars&find_loc=Mollafenari+Mah.%2C+34122+%C4%B0stanbul%2C+Turkey" },
    { id: "red-360", cat: "Bars & Rooftops", dist: "Galata / Beyoğlu",
      name: "360 Istanbul",
      addr: "İstiklal Cad. 163, Mısır Apartmanı, 8. Stock, Beyoğlu",
      descr: "Dachterrasse direkt über der İstiklal-Straße mit Rundumblick.",
      level: 3, tip: "Gehobene Preise. Karte vor dem Bestellen ansehen.",
      src: "https://www.therooftopguide.com/rooftop-bars-in-istanbul.html?from=lts" },
    { id: "red-mikla", cat: "Bars & Rooftops", dist: "Galata / Beyoğlu",
      name: "Mikla Rooftop Bar",
      addr: "Dach des The Marmara Pera, Tepebaşı, Beyoğlu",
      descr: "Bekannte Rooftop-Bar über einem Michelin-Restaurant, Blick auf Goldenes Horn und Altstadt.",
      level: 4, tip: "Eine der teuersten Adressen. Lohnt sich für einen besonderen Abend.",
      src: "https://yummyistanbul.com/best-bars-in-istanbul/" },
    { id: "red-bank", cat: "Bars & Rooftops", dist: "Karaköy",
      name: "The Bank Roof Bar",
      addr: "Bankalar Cad. 5, 7. Stock (The Bank Hotel), Karaköy",
      descr: "Offene Dachterrasse mit Blick über die Altstadt.",
      level: 3, tip: "Nur draußen, bei Regen oder Kälte eher nicht.",
      src: "https://www.therooftopguide.com/rooftop-bars-in-istanbul.html" },
    { id: "red-monkey", cat: "Bars & Rooftops", dist: "Galata / Beyoğlu",
      name: "Monkey Istanbul",
      addr: "Nejat Eczacıbaşı Binası, Şişhane, Beyoğlu",
      descr: "Rooftop mit Cocktails und Sonnenuntergang über dem Goldenen Horn.",
      level: 3, tip: "Zum Sonnenuntergang voll, früh kommen.",
      src: "https://yummyistanbul.com/best-bars-in-istanbul/" },
    { id: "red-hood", cat: "Bars & Rooftops", dist: "Kadıköy",
      name: "Hood Rooftop",
      addr: "Albay Faik Sözdener Cad. 31, 12. Stock, Moda, Kadıköy",
      descr: "Rooftop auf der asiatischen Seite mit Blick auf die europäische Skyline.",
      level: 2, tip: "Kadıköy ist deutlich günstiger als die Rooftops in Beyoğlu.",
      src: "https://www.therooftopguide.com/rooftop-bars-in-istanbul.html?from=lts" },
    { id: "red-arkaoda", cat: "Bars & Rooftops", dist: "Kadıköy",
      name: "Arkaoda",
      addr: "Kadıköy (Moda / Kneipenviertel)",
      descr: "Kultkneipe mit vielen türkischen Craft-Bieren vom Fass und Indie-Musik.",
      level: 2, tip: "Gut, wenn du mal kein Efes willst.",
      src: "https://turkoloco.com/blog/best-bars-istanbul-local-guide/" }
  ],

  /* Preis-Check: übliche Spannen in Lira. hi = Obergrenze für „fair“. */
  checks: [
    { id: "simit", n: "Simit (Sesamkringel)", lo: 15, hi: 25, g: "Essen" },
    { id: "cay", n: "Çay (Tee) im Teehaus", lo: 15, hi: 35, g: "Getränke", note: "In Touristencafés teils 80–120 ₺." },
    { id: "kahve", n: "Türkischer Kaffee", lo: 55, hi: 165, g: "Getränke" },
    { id: "wasser", n: "Wasser 1,5 l (Laden)", lo: 10, hi: 25, g: "Getränke" },
    { id: "doener", n: "Döner-Dürüm", lo: 120, hi: 220, g: "Essen", note: "Am İstiklal oft 150–250 ₺." },
    { id: "balik", n: "Balık Ekmek (Fischbrötchen)", lo: 120, hi: 200, g: "Essen" },
    { id: "lokanta", n: "Mittagessen im Esnaf Lokantası", lo: 250, hi: 500, g: "Essen" },
    { id: "bier", n: "Bier 0,5 l (Efes) in der Bar", lo: 80, hi: 250, g: "Bar & Shisha", note: "Im Laden ca. 125 ₺. Auf Rooftops und in Hotels 400 ₺ und mehr." },
    { id: "cocktail", n: "Cocktail in der Bar", lo: 250, hi: 400, g: "Bar & Shisha", note: "Auf Rooftops deutlich mehr. 600 ₺ in einer normalen Bar ist zu viel." },
    { id: "raki", n: "Rakı (ein Glas)", lo: 275, hi: 550, g: "Bar & Shisha" },
    { id: "shisha", n: "Shisha (Nargile)", lo: 200, hi: 450, g: "Bar & Shisha", note: "In Sultanahmet-Cafés um 400 ₺, in traditionellen Cafés deutlich weniger." },
    { id: "taxi", n: "Taxi (mit Kilometern)", taxi: true, g: "Unterwegs" },
    { id: "ikart", n: "Fahrt mit Istanbulkart", lo: 46, hi: 66, g: "Unterwegs" }
  ],

  taxi: { start: 71.94, km: 47.92, min: 230 },

  phrases: [
    ["Ne kadar?", "ne KA-dar", "Was kostet das?"],
    ["Fiyat listesi var mı?", "fi-JAT lis-te-SI var MÜ", "Gibt es eine Preisliste?"],
    ["Taksimetreyi açar mısınız?", "tak-si-met-re-JI a-TSCHAR mü-sü-nüs", "Machen Sie bitte das Taxameter an?"],
    ["Çok pahalı.", "tschok pa-ha-LÜ", "Das ist zu teuer."],
    ["Hesap, lütfen.", "he-SAP lüt-FEN", "Die Rechnung, bitte."],
    ["Fiş alabilir miyim?", "fisch a-la-bi-LIR mi-jim", "Kann ich eine Quittung bekommen?"],
    ["Kartla ödeyebilir miyim?", "KART-la ö-de-je-bi-LIR mi-jim", "Kann ich mit Karte zahlen?"],
    ["Hayır, teşekkürler.", "HA-jür te-schek-kür-LER", "Nein, danke."],
    ["Yardım edin!", "jar-DÜM e-DIN", "Hilfe!"]
  ],

  sources: [
    ["Taxi-Tarif", "https://tuerkeilife.de/istanbul-taxi/"],
    ["Istanbulkart", "https://tuerkeilife.de/istanbulkart/"],
    ["Streetfood", "https://istanbul.com/de/blog/street-food/istanbul-street-food-25-must-try-flavors"],
    ["Barpreise", "https://turkoloco.com/blog/best-bars-istanbul-local-guide/"],
    ["Alkoholpreise", "https://tuerkeilife.de/alkoholpreise-in-der-tuerkei-2026-bier-wein-raki-und-hotelpreise/"],
    ["Reisekosten", "https://simbye.com/de/blogs/blog/turkey-travel-costs-2026-budget-guide-istanbul-antalya-cappadocia"],
    ["Shisha-Cafés", "https://de.museumpass.istanbul/best-hookah-in-sultanahmet/"],
    ["Shisha-Regeln", "https://www.turkiye.de/de/nargile-shisha-tuerkei/"],
    ["Eintritt Hagia Sophia", "https://www.hagiasophia.gen.tr/de/hagia-sophia-eintrittspreis/"]
  ]
};
