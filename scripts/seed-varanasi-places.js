require("dotenv").config({ path: ".env.local" });
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: false,
});

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// 50 Varanasi-area records: 5 in each of the 10 Places to Visit categories (parent_id = 9652)
const PLACES_DATA = [
  // =========================================================
  // 1. Tourist Attractions (9653)
  // =========================================================
  {
    place_category_id: 9653,
    subcategory_id: 9660, // Boat Cruises & Waterfront Plazas
    name: "Dashashwamedh Ghat Ganga Aarti Point",
    business_type: "Tourist Attraction & Waterfront Plaza",
    locality: "Dashashwamedh",
    address: "Dashashwamedh Road, Main Riverfront Ghat, Varanasi",
    postal_code: "221001",
    latitude: 25.3069,
    longitude: 83.0104,
    tagline: "Iconic Evening Ganga Aarti & Heritage Riverfront Plaza",
    about:
      "Dashashwamedh Ghat is Varanasi's most celebrated riverfront attraction, renowned for the grand evening Agni Pooja and Ganga Aarti ritual, sunrise wooden boat rides, and vibrant spiritual ambiance.",
    banner_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9653,
    subcategory_id: 9654, // Iconic City Landmarks & Monuments
    name: "Namo Ghat Riverfront Promenade",
    business_type: "Iconic City Landmark & Monument",
    locality: "Rajghat",
    address: "Khidkiya Namo Ghat, Near Rajghat Bridge, Varanasi",
    postal_code: "221001",
    latitude: 25.3247,
    longitude: 83.0285,
    tagline: "Modern Sculptural Namaste Landmark & Riverfront Walkway",
    about:
      "Namo Ghat is Varanasi's flagship landscaped waterfront plaza featuring towering stone Namaste sculptures, open-air amphitheaters, jogging tracks, and ferry access along the Ganga.",
    banner_url: "https://images.unsplash.com/photo-1627894483216-2138af692e32?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1627894483216-2138af692e32?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9653,
    subcategory_id: 9658, // Cultural Arts & Experience Centers
    name: "Assi Ghat Subah-e-Banaras Cultural Plaza",
    business_type: "Cultural Arts & Experience Center",
    locality: "Assi Ghat",
    address: "Assi Ghat Riverfront, Bhadaini, Varanasi",
    postal_code: "221005",
    latitude: 25.2889,
    longitude: 83.0067,
    tagline: "Dawn Classical Music, Yoga & Riverfront Cultural Hub",
    about:
      "Assi Ghat is a lively southernmost cultural landmark hosting Subah-e-Banaras morning ragas, Vedic chanting, yoga sessions, and student-friendly riverside cafes.",
    banner_url: "https://images.unsplash.com/photo-1590766940554-634a7ed41450?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1590766940554-634a7ed41450?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9653,
    subcategory_id: 9655, // Observation Decks & Scenic Viewpoints
    name: "Kashi Vishwanath Corridor Ganga Viewing Deck",
    business_type: "Observation Deck & Scenic Viewpoint",
    locality: "Godowlia",
    address: "Lalita Ghat Corridor Plaza, Chowk, Varanasi",
    postal_code: "221001",
    latitude: 25.3109,
    longitude: 83.0107,
    tagline: "Panoramic Elevated Riverfront Deck Overlooking the Ganges",
    about:
      "The Kashi Vishwanath Dham Viewing Deck offers sweeping panoramic views of the crescent Ganga ghats, heritage sandstone pavilions, and illuminated river cruises.",
    banner_url: "https://images.unsplash.com/photo-1609766857041-ed402ea8069a?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1609766857041-ed402ea8069a?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9653,
    subcategory_id: 9659, // Light & Sound Show Arenas
    name: "Sarnath Dhamek Laser Light & Sound Arena",
    business_type: "Light & Sound Show Arena",
    locality: "Sarnath",
    address: "Dhamek Stupa Complex Grounds, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3811,
    longitude: 83.0245,
    tagline: "Evening Multimedia Narration of Gautam Buddha's First Sermon",
    about:
      "Held amidst the historic Sarnath archaeological complex, this open-air light and sound experience brings ancient Mauryan and Gupta history alive every evening.",
    banner_url: "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 2. Historical Places (9661)
  // =========================================================
  {
    place_category_id: 9661,
    subcategory_id: 9662, // Ancient Forts & Citadels
    name: "Ramnagar Fort & Royal Citadel",
    business_type: "Ancient Fort & Citadel",
    locality: "Ramnagar",
    address: "Ramnagar Fort Road, Eastern Bank of Ganga, Ramnagar, Varanasi",
    postal_code: "221008",
    latitude: 25.2704,
    longitude: 83.0258,
    tagline: "18th-Century Sandstone Citadel of the Kashi Naresh",
    about:
      "Built in 1750 by Raja Balwant Singh in Chunar sandstone, Ramnagar Fort stands overlooking the Ganges with grand courtyards, carved balconies, and royal durbar halls.",
    banner_url: "https://images.unsplash.com/photo-1587474260584-136574528ed5?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1587474260584-136574528ed5?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9661,
    subcategory_id: 9666, // Colonial & Classical Architecture
    name: "Man Singh Observatory (Jantar Mantar Kashi)",
    business_type: "Historic Astronomical Observatory",
    locality: "Dashashwamedh",
    address: "Man Mandir Ghat, Near Dashashwamedh, Varanasi",
    postal_code: "221001",
    latitude: 25.3078,
    longitude: 83.0111,
    tagline: "1737 Stone Astronomical Instruments by Sawai Jai Singh II",
    about:
      "Perched above Man Mandir Ghat, this historic astronomical observatory built by Maharaja Jai Singh II features massive masonry sundials and celestial measuring instruments.",
    banner_url: "https://images.unsplash.com/photo-1548013146-72479768bada?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1548013146-72479768bada?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9661,
    subcategory_id: 9662, // Ancient Forts & Citadels
    name: "Chet Singh Fort & Riverfront Bastion",
    business_type: "Riverfront Historic Fort",
    locality: "Banaras Ghats",
    address: "Chet Singh Ghat, Shivala, Varanasi",
    postal_code: "221001",
    latitude: 25.2977,
    longitude: 83.0082,
    tagline: "18th-Century Riverfront Fortress & Site of 1781 Uprising",
    about:
      "Chet Singh Fort features distinctive riverside bastions and arched gateways, marking the historic site of Maharaja Chet Singh's 1781 stand against Warren Hastings.",
    banner_url: "https://images.unsplash.com/photo-1599661046289-e31897846e41?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1599661046289-e31897846e41?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9661,
    subcategory_id: 9664, // Archaeological Ruins & Excavations
    name: "Rajghat Ancient Kashi Mound Excavations",
    business_type: "Archaeological Ruins & Excavations",
    locality: "Rajghat",
    address: "Rajghat Plateau, Near Kashi Station, Varanasi",
    postal_code: "221001",
    latitude: 25.3259,
    longitude: 83.0308,
    tagline: "2,800-Year-Old Urban Settlement Ruins of Ancient Kashi",
    about:
      "Archaeological excavations on the Rajghat plateau uncovered Northern Black Polished Ware, ancient brick fortifications, and seals dating back to the 8th century BCE.",
    banner_url: "https://images.unsplash.com/photo-1564507592333-c60657eea523?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1564507592333-c60657eea523?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9661,
    subcategory_id: 9663, // Royal Palaces & Havelis
    name: "Darbhanga Palace & Munshi Ghat Haveli",
    business_type: "Royal Palace & Heritage Haveli",
    locality: "Banaras Ghats",
    address: "Munshi & Darbhanga Ghat, Bangali Tola, Varanasi",
    postal_code: "221001",
    latitude: 25.3054,
    longitude: 83.0099,
    tagline: "Grand 1915 Chunar-Stone Riverfront Palace",
    about:
      "Constructed by the royal family of Darbhanga, this imposing riverside palace features neo-classical pillars, grand stone staircases, and dramatic reflections on the Ganga.",
    banner_url: "https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 3. Religious Places (9668)
  // =========================================================
  {
    place_category_id: 9668,
    subcategory_id: 9669, // Hindu Temples & Shrines
    name: "Shri Kashi Vishwanath Jyotirlinga Temple",
    business_type: "Sacred Jyotirlinga Hindu Temple",
    locality: "Godowlia",
    address: "Lahori Tola, Kashi Vishwanath Dham, Chowk, Varanasi",
    postal_code: "221001",
    latitude: 25.3109,
    longitude: 83.0107,
    tagline: "One of the Twelve Revered Jyotirlingas of Lord Shiva",
    about:
      "Located on the western bank of the sacred Ganga, Shri Kashi Vishwanath Temple is the spiritual heart of Varanasi, featuring gold-plated spires and the grand Dham corridor.",
    banner_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9668,
    subcategory_id: 9669, // Hindu Temples & Shrines
    name: "Sankat Mochan Hanuman Temple",
    business_type: "Historic Hindu Temple",
    locality: "Lanka",
    address: "Sankat Mochan Road, Saket Nagar, Lanka, Varanasi",
    postal_code: "221005",
    latitude: 25.2821,
    longitude: 83.0005,
    tagline: "Revered Temple Established by Goswami Tulsidas",
    about:
      "Set amidst peaceful green grounds near Lanka, Sankat Mochan Temple is dedicated to Lord Hanuman and is famous for devotional music concerts and Tuesday-Saturday darshan.",
    banner_url: "https://images.unsplash.com/photo-1609766857041-ed402ea8069a?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1609766857041-ed402ea8069a?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9668,
    subcategory_id: 9672, // Buddhist Monasteries & Stupas
    name: "Dhamek Stupa & Mulagandha Kuti Vihara",
    business_type: "Buddhist Stupa & Monastery",
    locality: "Sarnath",
    address: "Rishipattan Road, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3811,
    longitude: 83.0245,
    tagline: "Sacred Buddhist Pilgrimage Site Where Buddha Preached First Sermon",
    about:
      "The monumental cylindrical Dhamek Stupa and neighboring Mulagandha Kuti Vihara mark the sacred Deer Park in Sarnath where Lord Buddha delivered the Dhammacakkappavattana Sutta.",
    banner_url: "https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9668,
    subcategory_id: 9673, // Sikh Gurudwaras
    name: "Gurudwara Guru Bagh Sahib",
    business_type: "Historic Sikh Gurudwara",
    locality: "Bhelupur",
    address: "Gurubagh Crossing, Kamachha Road, Bhelupur, Varanasi",
    postal_code: "221010",
    latitude: 25.3046,
    longitude: 82.9937,
    tagline: "Sacred Shrine Blessed by Guru Nanak Dev Ji & Guru Tegh Bahadur Ji",
    about:
      "Gurudwara Guru Bagh Sahib commemorates the historic visits of Guru Nanak Dev Ji and Guru Tegh Bahadur Ji to Kashi, offering serene kirtan and daily langar.",
    banner_url: "https://images.unsplash.com/photo-1514222134-b57cbb8ce073?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1514222134-b57cbb8ce073?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9668,
    subcategory_id: 9671, // Cathedrals & Historic Churches
    name: "St. Mary's Cathedral Church Cantonment",
    business_type: "Cathedral & Historic Church",
    locality: "Cantonment",
    address: "The Mall Road, Varanasi Cantonment, Varanasi",
    postal_code: "221002",
    latitude: 25.3312,
    longitude: 82.9806,
    tagline: "Historic 1810 Garrison & Diocesan Cathedral in Cantt",
    about:
      "Built in the early 19th century amidst leafy Cantonment lawns, St. Mary's Cathedral is one of North India's oldest churches featuring classic colonial spires and peaceful prayer halls.",
    banner_url: "https://images.unsplash.com/photo-1548625149-fc4a29cf7092?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1548625149-fc4a29cf7092?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 4. Parks (9677)
  // =========================================================
  {
    place_category_id: 9677,
    subcategory_id: 9678, // Urban & City Central Parks
    name: "Shaheed Udyan Nagar Nigam Park",
    business_type: "Urban Central Park",
    locality: "Sigra",
    address: "Near Dr. Sampurnanand Sports Stadium, Sigra, Varanasi",
    postal_code: "221010",
    latitude: 25.3125,
    longitude: 82.9896,
    tagline: "Lush Central Walking Track, Fountains & Family Park in Sigra",
    about:
      "Shaheed Udyan is Sigra's favorite green urban park featuring shaded jogging tracks, manicured flower beds, musical fountains, and morning fitness zones.",
    banner_url: "https://images.unsplash.com/photo-1519331379826-f10be5486c6f?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1519331379826-f10be5486c6f?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9677,
    subcategory_id: 9679, // Botanical & Rose Gardens
    name: "Company Bagh (Maharaja Prabhu Narayan Park)",
    business_type: "Botanical & Rose Garden",
    locality: "Cantonment",
    address: "Nadesar Palace Road, Cantonment, Varanasi",
    postal_code: "221002",
    latitude: 25.3356,
    longitude: 82.9888,
    tagline: "Historic Colonial Gardens, Banyan Trees & Seasonal Blooms",
    about:
      "Located near Nadesar in Cantonment, Company Bagh offers tranquil pathways lined with century-old trees, seasonal rose beds, and serene picnic lawns.",
    banner_url: "https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9677,
    subcategory_id: 9680, // Zoological Parks & Deer Parks
    name: "Sarnath Deer Park & Eco Sanctuary",
    business_type: "Deer Park & Eco Sanctuary",
    locality: "Sarnath",
    address: "Near Thai Temple Road, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3792,
    longitude: 83.0218,
    tagline: "Peaceful Deer Reserve & Mini Aviary in Sarnath",
    about:
      "Adjoining the sacred Buddhist ruins of Rishipattana (ancient Deer Park), this tranquil reserve houses spotted deer, peacocks, and shaded botanical walkways.",
    banner_url: "https://images.unsplash.com/photo-1474511320723-9a56873867b5?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1474511320723-9a56873867b5?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9677,
    subcategory_id: 9678, // Urban & City Central Parks
    name: "Benia Bagh Heritage City Park",
    business_type: "Urban Central Park",
    locality: "Godowlia",
    address: "Benia Bagh Crossing, Near Nai Sarak, Varanasi",
    postal_code: "221001",
    latitude: 25.3131,
    longitude: 83.0044,
    tagline: "Redesigned Green Oasis & Pedestrian Plaza Near Godowlia",
    about:
      "Benia Bagh Park is a spacious green lung in the heart of Old Kashi, offering landscaped lawns, children's play areas, and underground parking convenience.",
    banner_url: "https://images.unsplash.com/photo-1496449903678-68ddcb189a24?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1496449903678-68ddcb189a24?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9677,
    subcategory_id: 9684, // Lakeside & Promenade Parks
    name: "Sant Ravidas Smarak Riverfront Park",
    business_type: "Riverfront Promenade Park",
    locality: "Lanka",
    address: "Nagwa Riverfront, Near Lanka, Varanasi",
    postal_code: "221005",
    latitude: 25.2794,
    longitude: 83.0102,
    tagline: "Scenic Riverfront Memorial Park Overlooking the Ganges",
    about:
      "Spanning expansive riverfront gardens near Nagwa and Lanka, Sant Ravidas Smarak Park features stone pavilions, lush lawns, and open breezes off the Ganga.",
    banner_url: "https://images.unsplash.com/photo-1501854140801-50d01698950b?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1501854140801-50d01698950b?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 5. Museums (9685)
  // =========================================================
  {
    place_category_id: 9685,
    subcategory_id: 9687, // History & Archaeology Museums
    name: "Sarnath Archaeological Museum",
    business_type: "Archaeological & History Museum",
    locality: "Sarnath",
    address: "Sarnath Museum Road, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3775,
    longitude: 83.0219,
    tagline: "Home of the National Emblem Ashoka Lion Capital",
    about:
      "Established in 1910, the Sarnath Archaeological Museum houses the iconic Mauryan Lion Capital of Ashoka, Gupta Buddha sculptures, and rare excavated antiquities.",
    banner_url: "https://images.unsplash.com/photo-1565060169194-19fabf63012c?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1565060169194-19fabf63012c?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9685,
    subcategory_id: 9686, // Art & Sculpture Galleries
    name: "Bharat Kala Bhavan Museum (BHU)",
    business_type: "Art & Sculpture Museum",
    locality: "Lanka",
    address: "Banaras Hindu University Campus, Lanka, Varanasi",
    postal_code: "221005",
    latitude: 25.2677,
    longitude: 82.9913,
    tagline: "Premier University Museum of Miniature Paintings, Sculptures & Textiles",
    about:
      "Founded in 1920 inside the BHU campus, Bharat Kala Bhavan preserves over 100,000 artifacts including Mughal miniature paintings, Banarasi brocades, and ancient stone sculptures.",
    banner_url: "https://images.unsplash.com/photo-1554907984-15263bfd63bd?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1554907984-15263bfd63bd?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9685,
    subcategory_id: 9687, // History & Archaeology Museums
    name: "Ramnagar Fort Saraswati Bhawan Royal Museum",
    business_type: "Royal Heritage Museum",
    locality: "Ramnagar",
    address: "Inside Ramnagar Fort Complex, Ramnagar, Varanasi",
    postal_code: "221008",
    latitude: 25.2704,
    longitude: 83.0258,
    tagline: "Vintage Royal Cars, Palanquins, Armory & Astronomical Clocks",
    about:
      "Saraswati Bhawan inside Ramnagar Fort displays the Kashi royal family's extraordinary collection of vintage American automobiles, medieval weaponry, ivory work, and rare manuscripts.",
    banner_url: "https://images.unsplash.com/photo-1580060839134-75a5edca2e99?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1580060839134-75a5edca2e99?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9685,
    subcategory_id: 9692, // Interactive & Wax Museums
    name: "Man Mahal Virtual Experiential Museum",
    business_type: "Interactive Heritage Museum",
    locality: "Dashashwamedh",
    address: "Man Mandir Ghat Palace, Dashashwamedh, Varanasi",
    postal_code: "221001",
    latitude: 25.3078,
    longitude: 83.0111,
    tagline: "3D Projections & Interactive Digital Journey Through Eternal Kashi",
    about:
      "Housed inside the historic 17th-century Man Mahal, this modern interactive museum presents immersive 3D projections on Varanasi's ghats, classical music, and weavers.",
    banner_url: "https://images.unsplash.com/photo-1518998053901-5348d3961a04?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1518998053901-5348d3961a04?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9685,
    subcategory_id: 9691, // Folk Culture & Tribal Art Museums
    name: "Deen Dayal Hastkala Sankul Craft Museum",
    business_type: "Handloom & Craft Heritage Museum",
    locality: "Pandeypur",
    address: "Bada Lalpur, Ring Road Corridor, Pandeypur Area, Varanasi",
    postal_code: "221002",
    latitude: 25.3672,
    longitude: 82.9765,
    tagline: "Banarasi Silk Weaving, Wooden Toys & GI Crafts Exhibition Museum",
    about:
      "The Trade Facilitation Centre & Craft Museum celebrates Varanasi's living artisan heritage with galleries dedicated to Banarasi zari brocade, repousse metalcraft, and terracotta art.",
    banner_url: "https://images.unsplash.com/photo-1566127444979-b3d2b654e3d7?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1566127444979-b3d2b654e3d7?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 6. Beaches (9693)
  // =========================================================
  {
    place_category_id: 9693,
    subcategory_id: 9694, // Golden Sand Public Beaches
    name: "Reti Sandbar (Across Assi River Beach)",
    business_type: "Riverfront Golden Sand Beach",
    locality: "Assi Ghat",
    address: "Eastern Sandbank Opposite Assi Ghat, Varanasi",
    postal_code: "221005",
    latitude: 25.2865,
    longitude: 83.0135,
    tagline: "Wide Golden Ganga Sandbar Accessible by Morning Boat Ride",
    about:
      "Famous locally as Reti, this expansive white-and-golden river sandbank across from Assi Ghat is Varanasi's favorite spot for sunrise walks, beach photography, and riverfront views.",
    banner_url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9693,
    subcategory_id: 9694, // Golden Sand Public Beaches
    name: "Ramnagar Opposite Ganga Golden Sand Bank",
    business_type: "Public Riverfront Sand Bank",
    locality: "Ramnagar",
    address: "Ramnagar Ghat Shoreline, Eastern Bank, Varanasi",
    postal_code: "221008",
    latitude: 25.2741,
    longitude: 83.0214,
    tagline: "Serene Sandy Shoreline Facing the Historic Ghats of Kashi",
    about:
      "Stretching north of Ramnagar Fort, this wide sandy riverbank offers unobstructed sunset views across the entire crescent of Varanasi's ancient stone ghats.",
    banner_url: "https://images.unsplash.com/photo-1473116763249-2faaef81ccda?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1473116763249-2faaef81ccda?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9693,
    subcategory_id: 9696, // Sunset & Rocky Promenades
    name: "Namo Ghat Waterfront Sand & Leisure Promenade",
    business_type: "Waterfront Promenade & River Beach",
    locality: "Rajghat",
    address: "Namo Ghat Shoreline, Near Rajghat, Varanasi",
    postal_code: "221001",
    latitude: 25.3249,
    longitude: 83.0291,
    tagline: "Clean Riverfront Sand Edge & Open Evening Promenade",
    about:
      "Namo Ghat's river edge blends gentle sandy shorelines with terraced stone promenades ideal for evening strolls, sunrise views, and family relaxation.",
    banner_url: "https://images.unsplash.com/photo-1506929562872-bb421503ef21?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1506929562872-bb421503ef21?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9693,
    subcategory_id: 9696, // Sunset & Rocky Promenades
    name: "Samne Ghat Sunset Riverfront Shore",
    business_type: "Sunset Riverfront Shore",
    locality: "Lanka",
    address: "Samne Ghat Bridge Riverbank, Lanka, Varanasi",
    postal_code: "221005",
    latitude: 25.2722,
    longitude: 83.0128,
    tagline: "Quiet Southern Ganga Shore Near BHU & Ramnagar Bridge",
    about:
      "Located near Samne Ghat and Lanka, this peaceful sandy stretch along the Ganga is popular with cyclists, evening walkers, and sunset photographers.",
    banner_url: "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1519046904884-53103b34b206?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9693,
    subcategory_id: 9699, // Eco & Turtle Nesting Beaches
    name: "Kashi Ganga Eco Sandbank & Turtle Nesting Shore",
    business_type: "Eco & Turtle Nesting River Beach",
    locality: "Banaras Ghats",
    address: "Eastern Bank Opposite Dashashwamedh, Banaras Ghats, Varanasi",
    postal_code: "221001",
    latitude: 25.3065,
    longitude: 83.0195,
    tagline: "Protected Riverine Sand Habitat for Freshwater Turtles & Birds",
    about:
      "Part of the scenic eastern sandbar across from the main ghats, this quiet sandy stretch supports freshwater river turtles, migratory gulls, and calm nature walks.",
    banner_url: "https://images.unsplash.com/photo-1468413253725-0d5181091126?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1468413253725-0d5181091126?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 7. Waterfalls (9700)
  // =========================================================
  {
    place_category_id: 9700,
    subcategory_id: 9702, // Tiered & Multi-Step Cascades
    name: "Rajdari & Devdari Waterfalls (Varanasi Excursion)",
    business_type: "Tiered & Multi-Step Waterfall",
    locality: "Ramnagar",
    address: "Via Ramnagar-Chakia Route, Varanasi Region, Uttar Pradesh",
    postal_code: "221008",
    latitude: 24.9562,
    longitude: 83.1755,
    tagline: "Twin Stepped Waterfalls 55 km from Varanasi in Chandra Prabha",
    about:
      "Varanasi's most iconic weekend waterfall destination, Rajdari and Devdari feature dramatic stepped rock cascades, viewing pavilions, and lush Vindhya forest trails.",
    banner_url: "https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9700,
    subcategory_id: 9705, // Natural Lagoon & Rock Pool Waterfalls
    name: "Lakhaniya Dari Waterfall & Natural Rock Pools",
    business_type: "Natural Lagoon & Rock Pool Waterfall",
    locality: "Lanka",
    address: "Ahraura-Lakhaniya Route via Samne Ghat, Varanasi Region",
    postal_code: "221005",
    latitude: 24.9858,
    longitude: 82.9994,
    tagline: "Crystal-Clear Valley Cascades & Prehistoric Cave Paintings Nearby",
    about:
      "An hour's drive south via Lanka and Ahraura, Lakhaniya Dari plunges down tiered sandstone cliffs into clear rock pools surrounded by scenic Vindhya hills.",
    banner_url: "https://images.unsplash.com/photo-1546587348-d12660c30c50?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1546587348-d12660c30c50?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9700,
    subcategory_id: 9704, // Monsoon Trekking Waterfalls
    name: "Vindham Falls Forest Cascade",
    business_type: "Monsoon Trekking Waterfall",
    locality: "Bhullanpur",
    address: "Via Bhullanpur-Mirzapur Highway, Varanasi Excursion Zone",
    postal_code: "221108",
    latitude: 25.0724,
    longitude: 82.5839,
    tagline: "Popular Forest Picnic Waterfall & Elevated Watchtower",
    about:
      "Accessible from west Varanasi via Bhullanpur, Vindham Falls offers roaring monsoon cascades, forest walkways, and panoramic hilltop views over the Vindhya valley.",
    banner_url: "https://images.unsplash.com/photo-1511497584788-876760111969?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1511497584788-876760111969?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9700,
    subcategory_id: 9703, // River Gorge & Canyon Waterfalls
    name: "Sidhnath Ki Dari Gorge Waterfall",
    business_type: "River Gorge & Canyon Waterfall",
    locality: "Ramnagar",
    address: "Chunar-Rajgarh Corridor via Ramnagar, Varanasi Region",
    postal_code: "221008",
    latitude: 24.9961,
    longitude: 82.9312,
    tagline: "Scenic Gorge Waterfall & Monsoon Trek Spot Near Varanasi",
    about:
      "Set along rocky sandstone gorges south of Ramnagar, Sidhnath Ki Dari delights trekkers and nature lovers with cascading streams and tranquil canyon backdrops.",
    banner_url: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9700,
    subcategory_id: 9701, // Plunge & Deep Forest Waterfalls
    name: "Tanda Falls Deep Forest Cascade",
    business_type: "Plunge & Deep Forest Waterfall",
    locality: "Shivpur",
    address: "Varanasi-Vindhya Excursion Route via Shivpur Bypass",
    postal_code: "221003",
    latitude: 25.0912,
    longitude: 82.5621,
    tagline: "Broad Plunge Waterfall & Peaceful Lakeside Forest Retreat",
    about:
      "A serene waterfall retreat accessible from Varanasi for day trips, featuring wide water curtains dropping into an emerald pool framed by woodland hills.",
    banner_url: "https://images.unsplash.com/photo-1433086966358-54859d0ed716?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1433086966358-54859d0ed716?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 8. Adventure Destinations (9706)
  // =========================================================
  {
    place_category_id: 9706,
    subcategory_id: 9708, // White Water Rafting & Kayaking
    name: "Kashi Ganga Kayaking & River Rowing Base",
    business_type: "Water Adventure & Kayaking Hub",
    locality: "Assi Ghat",
    address: "Assi Ghat Water Sports Zone, Varanasi",
    postal_code: "221005",
    latitude: 25.2886,
    longitude: 83.0072,
    tagline: "Guided Sunrise Kayaking & Stand-Up Paddle Trails on the Ganga",
    about:
      "Experience Varanasi's ancient ghats from the water with certified sunrise kayaking, rowing tours, and safety-guided paddle sessions starting from Assi Ghat.",
    banner_url: "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9706,
    subcategory_id: 9712, // Desert Safari & Dune Bashing Camps
    name: "Ganga Sandbar Quad ATV & Camel Trail Camp",
    business_type: "Sand Trail & Adventure Camp",
    locality: "Ramnagar",
    address: "Eastern Sandbar Opposite Ramnagar Ghat, Varanasi",
    postal_code: "221008",
    latitude: 25.2768,
    longitude: 83.0211,
    tagline: "ATV Quad Biking, Camel Rides & Sunset Sandbar Trails",
    about:
      "Located on the expansive Ganga sandbar near Ramnagar, this adventure camp offers ATV quad bike tracks, guided camel rides, and open riverfront sunset views.",
    banner_url: "https://images.unsplash.com/photo-1533130061792-64b345e4a833?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1533130061792-64b345e4a833?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9706,
    subcategory_id: 9710, // Wilderness Camping & Glamping Sites
    name: "Kashi Riverfront Luxury Tent City & Glamping",
    business_type: "Riverfront Glamping & Camping Site",
    locality: "Banaras Ghats",
    address: "Eastern Ganga Bank Eco-Camp Zone, Varanasi",
    postal_code: "221001",
    latitude: 25.3032,
    longitude: 83.0188,
    tagline: "Luxury Eco-Tents, Bonfire Evenings & Ghat Boat Transfers",
    about:
      "Set along the tranquil eastern sandy bank facing Varanasi's heritage ghats, this glamping enclave offers Swiss cottages, cultural evenings, and private boat ferries.",
    banner_url: "https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9706,
    subcategory_id: 9707, // Mountain Trekking & Hiking Trails
    name: "Vindhya Escarpment Trekking & Rock Trail Base",
    business_type: "Hiking & Rock Trail Destination",
    locality: "Bhullanpur",
    address: "Chakia-Vindhya Trailhead via Bhullanpur, Varanasi Region",
    postal_code: "221108",
    latitude: 24.9612,
    longitude: 83.1645,
    tagline: "Guided Ridge Hikes, Sandstone Caves & Forest Canyon Trails",
    about:
      "Ideal for weekend trekkers from Varanasi, these guided trails traverse Vindhya sandstone plateaus, waterfall gorges, and panoramic forest viewpoints.",
    banner_url: "https://images.unsplash.com/photo-1551632811-561732d1e306?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1551632811-561732d1e306?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9706,
    subcategory_id: 9714, // Zipline & Aerial Adventure Courses
    name: "Kashi Outdoor Zipline & Rope Adventure Park",
    business_type: "Zipline & Aerial Adventure Park",
    locality: "Mahmoorganj",
    address: "Ring Road Adventure Zone, Mahmoorganj-Babatpur Corridor, Varanasi",
    postal_code: "221010",
    latitude: 25.3395,
    longitude: 82.9522,
    tagline: "Zipline Runs, Burma Bridge, Wall Climbing & Team Obstacles",
    about:
      "An action-packed outdoor adventure park for families and college groups in Varanasi featuring high-rope courses, ziplining, rappelling walls, and archery.",
    banner_url: "https://images.unsplash.com/photo-1522163182402-834f871fd851?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1522163182402-834f871fd851?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 9. Wildlife Sanctuaries (9715)
  // =========================================================
  {
    place_category_id: 9715,
    subcategory_id: 9721, // Crocodile & Reptile Breeding Centers
    name: "Kachhua (Turtle) Wildlife Sanctuary Varanasi",
    business_type: "Riverine Turtle Wildlife Sanctuary",
    locality: "Banaras Ghats",
    address: "7-km Ganga River Stretch (Ramnagar to Rajghat), Varanasi",
    postal_code: "221001",
    latitude: 25.3088,
    longitude: 83.0155,
    tagline: "Historic Ganga Riverine Sanctuary for Freshwater Turtles & Dolphins",
    about:
      "Stretching along the Varanasi ghats, this riverine conservation zone protects endangered Indian softshell and roofed turtles alongside Gangetic river dolphins.",
    banner_url: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9715,
    subcategory_id: 9720, // Wildlife Safari Parks
    name: "Chandra Prabha Wildlife Sanctuary",
    business_type: "Wildlife Safari Sanctuary",
    locality: "Ramnagar",
    address: "Chakia Forest Division via Ramnagar, Varanasi Region",
    postal_code: "221008",
    latitude: 24.9482,
    longitude: 83.1812,
    tagline: "78 sq km Forest Reserve with Blackbuck, Chinkara & Waterfalls",
    about:
      "Located an hour southeast of Varanasi via Ramnagar, Chandra Prabha Wildlife Sanctuary protects spotted deer, nilgai, wild boars, and diverse birdlife amidst dense sal forests.",
    banner_url: "https://images.unsplash.com/photo-1516426122078-c23e76319801?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1516426122078-c23e76319801?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9715,
    subcategory_id: 9717, // Bird & Wetland Sanctuaries
    name: "Sarnath Bird & Wetland Conservation Reserve",
    business_type: "Bird & Wetland Sanctuary",
    locality: "Sarnath",
    address: "Sarnath Mini Zoo & Wetland Precinct, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3795,
    longitude: 83.0211,
    tagline: "Urban Avian Habitat for Peafowl, Herons & Winter Migrants",
    about:
      "Nestled beside Sarnath's ancient monastic groves, this quiet bird and deer conservation park attracts painted storks, parakeets, kingfishers, and migratory waterbirds.",
    banner_url: "https://images.unsplash.com/photo-1452570053594-1b985d6ea890?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1452570053594-1b985d6ea890?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9715,
    subcategory_id: 9717, // Bird & Wetland Sanctuaries
    name: "Varuna-Ganga Confluence Migratory Bird Sanctuary Zone",
    business_type: "Bird & Wetland Sanctuary",
    locality: "Pandeypur",
    address: "Adikeshav & Rajghat Confluence Wetlands, Varanasi",
    postal_code: "221002",
    latitude: 25.3315,
    longitude: 83.0402,
    tagline: "Winter Haven for Siberian Seagulls, Ruddy Shelducks & River Terns",
    about:
      "At the peaceful confluence of the Varuna and Ganga rivers, birdwatchers spot thousands of migratory black-headed gulls, cormorants, and winter waterfowl.",
    banner_url: "https://images.unsplash.com/photo-1444464666168-49d633b86797?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1444464666168-49d633b86797?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9715,
    subcategory_id: 9722, // Biosphere Reserves & Hill Valleys
    name: "BHU Botanical & Avian Biodiversity Sanctuary",
    business_type: "Biodiversity Sanctuary & Woodland",
    locality: "Lanka",
    address: "Banaras Hindu University Green Belt, Lanka, Varanasi",
    postal_code: "221005",
    latitude: 25.2671,
    longitude: 82.9901,
    tagline: "1,300-Acre Green Campus Reserve Sheltering Over 150 Bird Species",
    about:
      "The sprawling wooded avenues and botanical gardens of BHU act as a thriving urban wildlife sanctuary home to peacocks, owls, woodpeckers, and rare medicinal flora.",
    banner_url: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1448375240586-882707db888b?w=400&h=400&fit=crop",
  },

  // =========================================================
  // 10. Heritage Sites (9723)
  // =========================================================
  {
    place_category_id: 9723,
    subcategory_id: 9724, // UNESCO World Heritage Sites
    name: "Sarnath Ashoka Pillar & Buddhist Heritage Complex",
    business_type: "UNESCO Tentative Heritage Site",
    locality: "Sarnath",
    address: "Archaeological Park, Sarnath, Varanasi",
    postal_code: "221007",
    latitude: 25.3806,
    longitude: 83.0235,
    tagline: "Ancient Mauryan Ashoka Pillar, Dharmarajika & Chaukhandi Stupas",
    about:
      "A UNESCO Tentative World Heritage site, Sarnath preserves Emperor Ashoka's inscribed sandstone pillar base, ancient monastic viharas, and serene brick stupas.",
    banner_url: "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9723,
    subcategory_id: 9728, // Heritage Towns & Walled Cities
    name: "Kashi Heritage Walk & Old Walled Mohallas",
    business_type: "Living Heritage Quarter",
    locality: "Orderly Bazar",
    address: "Pakka Mahal & Vishwanath Gali Heritage Trail, Chowk, Varanasi",
    postal_code: "221001",
    latitude: 25.3116,
    longitude: 83.0112,
    tagline: "Guided Exploration of Centuries-Old Carved Stone Lanes & Temples",
    about:
      "Winding through Pakka Mahal and Chowk, Varanasi's ancient heritage lanes showcase carved sandstone doorways, hidden akharas, and living traditions spanning millennia.",
    banner_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9723,
    subcategory_id: 9726, // Historic Stepwells (Baolis)
    name: "Lolark Kund Historic Sacred Stepwell",
    business_type: "Historic Sacred Stepwell (Baoli)",
    locality: "Bhelupur",
    address: "Bhadaini, Near Tulsi Ghat, Bhelupur, Varanasi",
    postal_code: "221010",
    latitude: 25.2919,
    longitude: 83.0056,
    tagline: "Ancient Stepped Sun-Temple Tank Mentioned in the Mahabharata",
    about:
      "Lolark Kund is an ancient stone-stepped kund near Tulsi Ghat dedicated to Surya (the Sun God), revered for millennia and hosting the annual Lolark Shashti festival.",
    banner_url: "https://images.unsplash.com/photo-1590766940554-634a7ed41450?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1590766940554-634a7ed41450?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9723,
    subcategory_id: 9729, // Living Craft & Artisan Villages
    name: "Pilokothi & Madanpura Banarasi Weaver Craft Village",
    business_type: "Living Craft & Artisan Village",
    locality: "Pilokothi",
    address: "Pilokothi Handloom Cluster, Varanasi",
    postal_code: "221001",
    latitude: 25.3238,
    longitude: 83.0169,
    tagline: "Traditional Pit-Loom Banarasi Silk & Zari Brocade Cluster",
    about:
      "Pilokothi is the historic heart of Varanasi's GI-tagged Banarasi silk weaving heritage, where master karigars craft intricate gold zari sarees on traditional handlooms.",
    banner_url: "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=400&h=400&fit=crop",
  },
  {
    place_category_id: 9723,
    subcategory_id: 9727, // Royal Tombs, Chhatris & Mausoleums
    name: "Lal Khan Tomb & Rajghat Heritage Mausoleum",
    business_type: "Historic Tomb & Heritage Monument",
    locality: "Rajghat",
    address: "Rajghat Plateau, Near Malviya Bridge, Varanasi",
    postal_code: "221001",
    latitude: 25.3266,
    longitude: 83.0321,
    tagline: "1773 Glazed-Tile Mughal-Era Mausoleum Protected by ASI",
    about:
      "Built in 1773 CE overlooking the Varuna-Ganga confluence, Lal Khan's Tomb is an ASI-protected heritage monument adorned with traditional glazed tiles and landscaped gardens.",
    banner_url: "https://images.unsplash.com/photo-1587474260584-136574528ed5?w=1200&h=450&fit=crop",
    logo_url: "https://images.unsplash.com/photo-1587474260584-136574528ed5?w=400&h=400&fit=crop",
  },
];

async function run() {
  let inserted = 0;
  let updated = 0;

  for (let i = 0; i < PLACES_DATA.length; i++) {
    const place = PLACES_DATA[i];
    const slug = `${slugify(place.name)}-${slugify(place.locality)}-varanasi`;
    const phone = `+91 542 240 ${String(1100 + i).padStart(4, "0")}`;
    const email = `visit.${slugify(place.name).slice(0, 24)}@kashitourism.in`;
    const categoryIds = [9652, place.place_category_id];
    const subcategoryIds = Array.from(new Set([place.place_category_id, place.subcategory_id]));

    const existing = await pool.query(
      "SELECT id FROM business_profiles WHERE slug = $1 OR name = $2 LIMIT 1",
      [slug, place.name]
    );

    if (existing.rows.length > 0) {
      await pool.query(
        `UPDATE business_profiles
         SET category_id = $1,
             subcategory_id = $2,
             category_ids = $3,
             subcategory_ids = $4,
             business_type = $5,
             country_code = 'IN',
             state = 'Uttar Pradesh',
             district = 'Varanasi',
             city = 'Varanasi',
             locality = $6,
             address = $7,
             postal_code = $8,
             latitude = $9,
             longitude = $10,
             tagline = $11,
             about = $12,
             logo_url = $13,
             banner_url = $14,
             is_verified = true,
             verification_status = 'verified',
             is_active = true,
             updated_at = NOW()
         WHERE id = $15`,
        [
          9652,
          place.subcategory_id,
          categoryIds,
          subcategoryIds,
          place.business_type,
          place.locality,
          place.address,
          place.postal_code,
          place.latitude,
          place.longitude,
          place.tagline,
          place.about,
          place.logo_url,
          place.banner_url,
          existing.rows[0].id,
        ]
      );
      updated++;
    } else {
      await pool.query(
        `INSERT INTO business_profiles (
           name,
           slug,
           category_id,
           subcategory_id,
           category_ids,
           subcategory_ids,
           business_type,
           country_code,
           state,
           district,
           city,
           locality,
           address,
           postal_code,
           latitude,
           longitude,
           phone,
           whatsapp,
           email,
           tagline,
           about,
           logo_url,
           banner_url,
           is_verified,
           verification_status,
           is_active,
           is_featured,
           created_at,
           updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           'IN', 'Uttar Pradesh', 'Varanasi', 'Varanasi',
           $8, $9, $10, $11, $12, $13, $13, $14,
           $15, $16, $17, $18,
           true, 'verified', true, true, NOW(), NOW()
         )`,
        [
          place.name,
          slug,
          9652,
          place.subcategory_id,
          categoryIds,
          subcategoryIds,
          place.business_type,
          place.locality,
          place.address,
          place.postal_code,
          place.latitude,
          place.longitude,
          phone,
          email,
          place.tagline,
          place.about,
          place.logo_url,
          place.banner_url,
        ]
      );
      inserted++;
    }
  }

  console.log(`Seed complete: inserted=${inserted}, updated=${updated}, total=${PLACES_DATA.length}`);

  const summary = await pool.query(`
    SELECT c.id, c.name, COUNT(bp.id)::int AS total_places
    FROM categories c
    LEFT JOIN business_profiles bp
      ON bp.category_id = 9652
     AND COALESCE(bp.is_active, true) = true
     AND bp.city ILIKE '%Varanasi%'
     AND (bp.subcategory_id = c.id OR c.id = ANY(COALESCE(bp.subcategory_ids, '{}')))
    WHERE c.parent_id = 9652 AND c.is_deleted = FALSE
    GROUP BY c.id, c.name
    ORDER BY c.id
  `);

  console.table(summary.rows);
}

run()
  .catch((err) => {
    console.error("Error seeding Varanasi places:", err);
    process.exit(1);
  })
  .finally(() => pool.end());
