// Vídeos de clientes e avaliações fixos por produto (só nos produtos listados aqui)

export type CustomerVideo = { src: string; poster: string; caption: string };

export type CustomerReview = {
  photo: string;
  title: string;
  body: string;
  author: string;
  when: string;
};

export type SocialProof = {
  videosTitle: string;
  videos: CustomerVideo[];
  rating: { average: string; count: string };
  reviews: CustomerReview[];
};

const skylineDir = "/midia/produtos/skyline-max-triple-waterproof";

export const socialProof: Record<string, SocialProof> = {
  "skyline-max-triple-waterproof": {
    videosTitle: "Over 5,000 satisfied men across the United States.",
    videos: [
      { caption: "Hoka Skyline Triple Black", n: "01" },
      { caption: "Hoka Skyline Triple White", n: "02" },
      { caption: "Hoka Skyline Triple Black", n: "03" },
      { caption: "Hoka Skyline Triple Black", n: "04" },
      { caption: "Hoka Skyline Triple White", n: "05" },
      { caption: "Hoka Skyline Triple Black", n: "06" },
    ].map(({ caption, n }) => ({
      caption,
      src: `${skylineDir}/videos/${n}.mp4`,
      poster: `${skylineDir}/videos/${n}.webp`,
    })),
    rating: { average: "4.9", count: "5,063" },
    reviews: [
      {
        title: "Cushion that still feels quick",
        body: "The Skyline Max has a soft step but it rolls you forward in a smooth way. The mesh breathes well and the fit locks in without pressure. I wore them all afternoon and my feet stayed fresh.",
        author: "Takoda M.",
        when: "3 days ago",
      },
      {
        title: "Exactly the black pair I needed",
        body: "All black looks clean with everything. The foam takes the sting out of long days on my feet and the rocker makes walking feel easy. Shipping was fast and the box arrived in great shape.",
        author: "Chayton R.",
        when: "1 week ago",
      },
      {
        title: "Clean look and amazing support",
        body: "I love the all-white design, it looks super fresh in person. The cushioning is incredible and really helps with my knee pain during long walks. Fits perfectly right out of the box.",
        author: "Liam T.",
        when: "2 days ago",
      },
      {
        title: "Perfect for both of us!",
        body: "Got the black pair for myself and the white pair for my husband. We are both amazed by the comfort and support! The foam feels incredibly plush on long walks. Definitely our new favorite everyday shoes.",
        author: "Sarah M.",
        when: "5 days ago",
      },
      {
        title: "Great for long city days",
        body: "Light midsole and soft lining make all day wear easy. The rubber outsole grips wet sidewalks and the upper holds shape. If you like a roomy forefoot this works well without feeling loose.",
        author: "Nodin W.",
        when: "2 weeks ago",
      },
      {
        title: "Perfect for running and everyday wear",
        body: "Just received my pair and the unboxing experience was great. The mesh upper is very breathable and the sole gives that signature plush feel. Very happy with my purchase.",
        author: "James B.",
        when: "1 week ago",
      },
      {
        title: "Comfort is real and delivery was quick",
        body: "Came in the original box with tags and everything looked perfect. The foam is plush and the rocker makes my walk feel natural. Ordered Friday and got them Tuesday which was great.",
        author: "Elan K.",
        when: "3 weeks ago",
      },
      {
        title: "True to size with a stable ride",
        body: "Went with my usual size and it fits well. The platform feels steady and the cushioning is generous without feeling heavy. The triple black look stays sharp after many wears.",
        author: "Atsidi P.",
        when: "1 month ago",
      },
      {
        title: "Excellent traction and stability",
        body: "Took these out for a trail walk and they held up beautifully. The grip is fantastic even on uneven surfaces, and they clean up nicely too. Highly recommend for active days!",
        author: "Elena R.",
        when: "3 weeks ago",
      },
    ].map((r, i) => ({ ...r, photo: `${skylineDir}/reviews/0${i + 1}.webp` })),
  },
};
