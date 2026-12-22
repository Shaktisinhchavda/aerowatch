// Sample recordings. Detections and notes were computed ahead of time by the same pipeline.
export const examples = {
  delivery: {
    ground: true,
    name: "Residential gate",
    overview: "Two people exchange a parcel across a gate",
    zone: [0.18, 0.23, 0.62, 0.82],
    dwell: 4,
    threshold: 0.6,
    credit: [
      "https://www.pexels.com/video/man-delivering-a-package-6994589/",
      "Pexels · Residential gate",
    ],
  },
  door: {
    ground: true,
    name: "Front door approach",
    overview: "A courier walks up the path to a doorway",
    zone: [0.21, 0.12, 0.79, 0.49],
    dwell: 4,
    threshold: 0.6,
    credit: [
      "https://www.pexels.com/video/delivery-man-walking-towards-a-house-7362658/",
      "Pexels · Front door",
    ],
  },
  van: {
    ground: true,
    name: "Driver exits van",
    overview: "A driver gets out and walks away from a parked van",
    zone: null,
    dwell: 5,
    threshold: 0.6,
    credit: [
      "https://www.pexels.com/video/a-delivery-man-stepping-out-of-a-white-van-6170426/",
      "Pexels · Van stop",
    ],
  },
  lot: {
    overview: "The camera rotates over parked vehicles",
    name: "North parking lot",
    zone: [0.4, 0.42, 0.6, 0.6],
    dwell: 5,
    threshold: 0.6,
    credit: [
      "https://www.pexels.com/video/an-aerial-view-of-a-parking-lot-5957716/",
      "Sergey Rudakov · Pexels",
    ],
  },
  sidewalk: {
    overview: "Pedestrians stand on the corner as traffic passes",
    name: "Sidewalk presence",
    zone: [0.45, 0.46, 0.52, 0.63],
    dwell: 10,
    threshold: 0.5,
    credit: [
      "https://www.pexels.com/video/people-holding-signages-by-the-intersection-sidewalk-4617429/",
      "Pexels · Intersection sidewalk",
    ],
  },
  gate: {
    overview: "Vehicles pass through the toll lanes in both directions",
    name: "Toll gate crossings",
    zone: [0.09, 0.38, 0.91, 0.69],
    dwell: 10,
    threshold: 0.6,
    credit: [
      "https://www.pexels.com/video/aerial-footage-of-a-toll-booth-in-the-highway-3315083/",
      "Tom Fisk · Pexels",
    ],
  },
};
