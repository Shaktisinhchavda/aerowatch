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
  fire: {
    name: "Truck fire response",
    overview: "Fire engines spray water on a smoking truck",
    zone: null,
    dwell: 5,
    threshold: 0.6,
    reader: "gemini-3.5-flash-lite",
    // The clip came without a flight log, so this one is simulated and labelled as such.
    flight: "./fire.flight.csv",
    credit: [
      "https://www.pexels.com/video/aerial-view-of-firefighters-extinguishing-truck-fire-34004214/",
      "Pexels · Truck fire",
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
