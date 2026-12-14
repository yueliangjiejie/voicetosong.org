export const tracks = [
  {
    seconds: 36, title: "Paper Star", label: "For your child", file: "/music-gift/example.mp3", clip: "/music-gift/star-clip.mp3",
    to: "Ellie", from: "Mom", note: "Happy birthday, Ellie. Wherever you go, keep that starlight in your eyes.",
    times: [8.9,13.1,17.4,21.8,26.1,30.7],
    lines: ["You tucked a little paper star", "Between the pages of your book", "The wind turned one and there you are",
      "In every little place I look", "Happy birthday, my little light", "Keep that starlight in your eyes"],
  },
  {
    seconds: 35, title: "Yellow Umbrella", label: "For Mom", file: "/music-gift/umbrella.mp3", clip: "/music-gift/umbrella-clip.mp3",
    to: "Mom", from: "Ellie", note: "Happy birthday, Mom. This time I’ll hold the umbrella. Let’s take the long way home.",
    times: [0.5,4.9,9.4,14.2,18.4,23.6],
    lines: ["Your yellow umbrella leaned my way", "You walked me home through pouring rain", "My books stayed dry, your coat got wet",
      "A little thing I won't forget", "Happy birthday, Mom, today", "I'll hold the rain away"],
  },
  ...[["warm","Warm","Acoustic guitar"],["quiet","Tender","Soft piano"],["bright","Joyful","Upbeat pop"],["retro","Nostalgic","Mellow soul"]].map(([mood,title,label])=>({
    mood,title,label,instrumental:true,seconds:24,file:"/music-gift/"+mood+".mp3",clip:"/music-gift/"+mood+"-clip.mp3",
    to:"",from:"",note:"",times:[],lines:[],
  })),
];
