// Times refer to the local masters, in seconds. Lyrics are displayed, not sung.
export interface Song {
  title: string;
  src: string;
  length: number;
  phase: "warm" | "move" | "rest";
  lyrics: readonly (readonly [number, string])[];
}

export const songs: readonly Song[] = [
  {
    title: "Window Seat", phase: "warm", src: "/music/Window-Seat.mp3", length: 60,
    lyrics: [
      [0, "Daylight slips under the door"],
      [5, "Draws a road across my floor"],
      [10, "I lace my shoes in yellow light"],
      [15, "Let the city take its time"],
      [20, "One step, then another"],
      [25, "Sun on my shoulder"],
      [30, "One step, then another"],
      [35, "The sky opens wider"],
      [40, "Every window turns to gold"],
      [45, "Every corner, something new"],
      [50, "One step, then another"],
      [55, "I’m coming into view"],
    ],
  },
  {
    title: "Steady State", phase: "move", src: "/music/Steady-State.mp3", length: 96,
    lyrics: [
      [0, "Two feet tracing a line"],
      [4.4, "Loose hands keeping the time"],
      [8.8, "Hear the train on the bridge"],
      [13.2, "I find my rhythm in it"],
      [17.6, "Round and round the river bends"],
      [22, "My shadow runs ahead again"],
      [26.4, "I let it go, I keep my pace"],
      [30.8, "I’ve got room, I’ve got space"],
      [35.2, "I can hear the water now"],
      [39.6, "Underneath the city sound"],
      [44, "Every little wave of blue"],
      [48.4, "Pulls me through, pulls me through"],
      [52.8, "Round and round the river bends"],
      [57.2, "My shadow runs ahead again"],
      [61.6, "I let it go, I keep my pace"],
      [66, "I’ve got room, I’ve got space"],
      [70.4, "Streetlights blink in double time"],
      [74.8, "Two feet tracing a line"],
      [79.2, "Every little wave of blue"],
      [83.6, "Pulls me through, pulls me through"],
      [88, "I let it go, I keep my pace"],
      [92, "I’ve got room, I’ve got space"],
    ],
  },
  {
    title: "Blue Hour", phase: "rest", src: "/music/Blue-Hour.mp3", length: 96,
    lyrics: [
      [0, "The lake is holding up the sky"],
      [6.4, "I watch the last train roll on by"],
      [12.8, "I leave the day beside my shoes"],
      [19.2, "And let my shoulders come unloose"],
      [25.6, "Blue hour, stay a little longer"],
      [32, "Let the quiet gather round"],
      [38.4, "The moon is silver on the water"],
      [44.8, "My feet are warm against the ground"],
      [51.2, "A paper boat slips out of sight"],
      [57.6, "It takes my hurry for the night"],
      [64, "Blue hour, stay a little longer"],
      [70.4, "Let the quiet gather round"],
      [76.8, "The moon is silver on the water"],
      [83.2, "My feet are warm against the ground"],
      [89.6, "I’m home before the stars come out"],
    ],
  },
];

export function lyricAt(song: Song, seconds: number) {
  for (let i = song.lyrics.length - 1; i >= 0; i--) {
    if (seconds >= song.lyrics[i][0]) return song.lyrics[i][1];
  }
  return "";
}
