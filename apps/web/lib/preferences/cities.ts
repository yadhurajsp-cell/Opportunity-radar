// Starter list of city centres for choosing a search location.
// Milestone 5 replaces this with free-text place search (geocoding).
// Coordinates are city centres: [slug, display name, latitude, longitude].
export const CITIES = [
  ["ahmedabad", "Ahmedabad", 23.0225, 72.5714],
  ["bengaluru", "Bengaluru", 12.9716, 77.5946],
  ["bhopal", "Bhopal", 23.2599, 77.4126],
  ["bhubaneswar", "Bhubaneswar", 20.2961, 85.8245],
  ["chandigarh", "Chandigarh", 30.7333, 76.7794],
  ["chennai", "Chennai", 13.0827, 80.2707],
  ["coimbatore", "Coimbatore", 11.0168, 76.9558],
  ["dehradun", "Dehradun", 30.3165, 78.0322],
  ["delhi", "Delhi", 28.6139, 77.209],
  ["goa", "Goa (Panaji)", 15.4909, 73.8278],
  ["gurugram", "Gurugram", 28.4595, 77.0266],
  ["guwahati", "Guwahati", 26.1445, 91.7362],
  ["hyderabad", "Hyderabad", 17.385, 78.4867],
  ["indore", "Indore", 22.7196, 75.8577],
  ["jaipur", "Jaipur", 26.9124, 75.7873],
  ["kanpur", "Kanpur", 26.4499, 80.3319],
  ["kochi", "Kochi", 9.9312, 76.2673],
  ["kolkata", "Kolkata", 22.5726, 88.3639],
  ["lucknow", "Lucknow", 26.8467, 80.9462],
  ["madurai", "Madurai", 9.9252, 78.1198],
  ["mangaluru", "Mangaluru", 12.9141, 74.856],
  ["mumbai", "Mumbai", 19.076, 72.8777],
  ["mysuru", "Mysuru", 12.2958, 76.6394],
  ["nagpur", "Nagpur", 21.1458, 79.0882],
  ["noida", "Noida", 28.5355, 77.391],
  ["patna", "Patna", 25.5941, 85.1376],
  ["pune", "Pune", 18.5204, 73.8567],
  ["raipur", "Raipur", 21.2514, 81.6296],
  ["ranchi", "Ranchi", 23.3441, 85.3096],
  ["surat", "Surat", 21.1702, 72.8311],
  ["thiruvananthapuram", "Thiruvananthapuram", 8.5241, 76.9366],
  ["tiruchirappalli", "Tiruchirappalli", 10.7905, 78.7047],
  ["vellore", "Vellore", 12.9165, 79.1325],
  ["vijayawada", "Vijayawada", 16.5062, 80.648],
  ["visakhapatnam", "Visakhapatnam", 17.6868, 83.2185],
] as const;

export type CitySlug = (typeof CITIES)[number][0];

export function findCity(slug: string) {
  const c = CITIES.find(([s]) => s === slug);
  return c ? { slug: c[0], name: c[1], lat: c[2], lon: c[3] } : null;
}
