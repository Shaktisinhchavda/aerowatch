// Sample recordings. Detections and notes were computed ahead of time by the same pipeline.
export const examples = {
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
};
