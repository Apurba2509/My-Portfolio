// Where the portrait's eyes are, in % of the picture: eye box [left, top, width, height] and iris
// [centre x, centre y, diameter]. `lids` are the opening's top and bottom edges as curves
// (a, b, c in ax² + bx + c, across the box), so a close-up of the eye can be drawn sharp.
export const EYES = [
  { name: "left", box: [33.457, 40.471, 10.638, 7.068], iris: [39.537, 44.019, 7.181], lids: [2.194, -2.069, 0.519, -1.123, 1.16, 0.661] },
  { name: "right", box: [56.011, 40.471, 11.117, 6.911], iris: [60.478, 43.995, 6.968], lids: [2.122, -2.094, 0.544, -1.076, 1.087, 0.705] },
];
