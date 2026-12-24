#pragma once

// The Ocean's second engine: the code in the assembly files beside this one
// instead of the compiled passes. Everything is checked here, because assembly
// checks nothing: a call that could go wrong does nothing, and says so.

#include <cstdint>

#include "ocean_chip.h"

#ifndef OCEAN_ASSEMBLY

// Another processor has the compiled passes only.
namespace gea::host::ocean_native {

inline std::int32_t ready() { return 0; }
inline std::int32_t reclaim() { return 0; }
inline std::int32_t step(const auto &...) { return 0; }
inline std::int32_t optics(const auto &...) { return 0; }
inline std::int32_t wipe(const auto &...) { return 0; }
inline std::int32_t outline(const auto &...) { return 0; }
inline std::int32_t fill(const auto &...) { return 0; }
inline std::int32_t lend(const auto &...) { return 0; }
inline std::int32_t layBy(const auto &...) { return 0; }
inline std::int32_t paint(const auto &...) { return 0; }
inline std::int32_t lens(const auto &...) { return 0; }

}  // namespace gea::host::ocean_native

#else

#include <atomic>
#include <bit>
#include <chrono>
#include <cstddef>
#include <cstdio>
#include <thread>
#include <type_traits>

#include "ocean_boat.h"
#include "ocean_motion.h"
#include "ocean_water.h"

// In the order ocean_paint.S has them.
struct OceanStrip {
  std::uint16_t *out;
  std::int32_t y;
  std::int32_t rows;
  std::int32_t fresh;
  void *work;
  void *tones;
  const void *constants;
  const std::int32_t *frame;
  const void *noise;
  const void *vignette;
  const void *sun;
  const void *glyph;
  const void *tiles;
  const void *ground;
  const void *picture;
  const void *marks;
  const std::int32_t *markRow;
  const void *second;
  const void *depths;
  const void *seen;
  const void *lefts;
  const void *rights;
  void *calm;
  const void *first;
  const void *next;
  const void *glass;
  std::int32_t dotX;
  std::int32_t dotY;
  std::int32_t boat;
  std::int32_t drops;
  std::int32_t pearls;
  const void *laid;
  std::int32_t laidFrom;
  std::int32_t laidRows;
};

// In the order ocean_lens.S has them.
struct OceanLens {
  const std::uint16_t *above;
  std::uint16_t *out;
  std::int32_t *line;
  const std::int32_t *before;
  const std::int32_t *share;
  std::int32_t near;
  std::int32_t width;
  std::int32_t low;
};

extern "C" void ocean_lens(const OceanLens *row);
extern "C" const std::int16_t ocean_paint_constants[];
extern "C" void ocean_paint(const OceanStrip *strip);
extern "C" std::uint32_t ocean_lay_by(const OceanStrip *strip, std::int32_t first, std::int32_t rows, void *store, const void *tables,
                                      std::int32_t end);
extern "C" void ocean_scatter(const std::int32_t *call);
extern "C" void ocean_solve(const std::int32_t *call);
extern "C" void ocean_skim(const std::int32_t *call);
extern "C" void ocean_advect(std::int32_t *call);
extern "C" void ocean_densities(std::int32_t *call);
extern "C" void ocean_distances(std::int32_t *call);
extern "C" void ocean_fields(std::int32_t *call);
extern "C" void ocean_light(std::int32_t *call);
extern "C" void ocean_spray(std::int32_t *call);
extern "C" void ocean_bubbles(std::int32_t *call);
extern "C" void ocean_sway(std::int32_t *motion, std::int32_t *call);
extern "C" void ocean_turn_over(std::int32_t *motion, std::int32_t *call);
extern "C" void ocean_sail(std::int32_t *motion, std::int32_t *call);
extern "C" void ocean_boat_wipe(std::int32_t *call);
extern "C" void ocean_boat_outline(std::int32_t *call);
extern "C" void ocean_boat_fill(std::int32_t *call);

namespace gea::host::ocean_native {

inline std::int32_t ready() { return 1; }

inline bool aligned(const void *pointer) { return (reinterpret_cast<std::uintptr_t>(pointer) & 15u) == 0; }

// An array is itself where it is an argument, and referred to where a field has it.
template <typename Array>
const auto &itself(const Array &array) {
  if constexpr (requires { array->data(); })
    return *array;
  else
    return array;
}

template <typename Array>
bool holds(const Array &array, std::size_t count) {
  return itself(array).size() >= count;
}

template <typename Array>
auto *at(const Array &array) {
  const auto *cells = itself(array).data();

  return const_cast<std::remove_const_t<std::remove_pointer_t<decltype(cells)>> *>(cells);
}

template <typename Array>
std::int32_t word(const Array &array) {
  return static_cast<std::int32_t>(reinterpret_cast<std::intptr_t>(at(array)));
}

// The compiled passes take over what this one will not do. That must not go
// unnoticed: the face says which engine runs.
inline std::int32_t refuse(const char *what, unsigned which = 0) {
  static bool said = false;

  if (!said) printf("Ocean: the assembly refused to %s (%x)\n", what, which);
  said = true;
  return 0;
}

// The arrays of water.ts, where ocean_water.h wants them.
template <typename Water>
bool describe(const Water &water, std::int32_t (&call)[O_WORDS]) {
  bool fits = true;
  const auto put = [&](int offset, const auto &array, std::size_t count) {
    fits = fits && holds(array, count);
    call[offset / 4] = static_cast<std::int32_t>(reinterpret_cast<std::intptr_t>(at(array)));
  };
  constexpr std::size_t kCells = 80 * 80;

  put(O_X, water->x, 8192);
  put(O_Y, water->y, 8192);
  put(O_U, water->u, 8192);
  put(O_V, water->v, 8192);
  put(O_FOAM, water->foam, 8192);
  put(O_CHIP, water->chip, 16552);
  put(O_GRID, water->grid, 40320);
  put(O_FACE_U, water->faceU, 8320);
  put(O_FACE_V, water->faceV, 8320);
  put(O_BASE_U, water->baseU, kCells);
  put(O_BASE_V, water->baseV, kCells);
  put(O_SHARE, water->share, 2048);
  put(O_FACE_X, water->faceX, kCells + 80);
  put(O_FACE_Y, water->faceY, kCells + 80);
  put(O_ROOM, water->room, kCells);
  put(O_AIR, water->air, 8320);
  put(O_FOAMY, water->foamy, 128);
  put(O_RAMP, water->ramp, 80);
  put(O_WIND, water->wind, 80);
  put(O_RIMS, water->rims, 4096);
  put(O_RIM_ROWS, water->rimRows, 160);
  put(O_SHORE, water->shore, static_cast<std::size_t>(water->shores));
  put(O_SHORE_ROWS, water->shoreRows, 160);
  put(O_WHOLE, water->whole, 160);
  put(O_SURFACE, water->surface, 80);
  put(O_BOTTOM, water->bottom, 80);
  put(O_SKIN, water->skin, 80);
  put(O_WALL, water->wall, static_cast<std::size_t>(water->wallRows) * 256);
  put(O_FLYING, water->flying, 256);
  for (int offset : {O_X, O_Y, O_U, O_V, O_FOAM, O_CHIP, O_GRID, O_FACE_U, O_FACE_V, O_BASE_U, O_BASE_V, O_AIR, O_RAMP, O_WIND, O_FACE_X,
                     O_FACE_Y})
    fits = fits && (call[offset / 4] & 15) == 0;
  call[O_COUNT / 4] = water->count;
  call[O_TOP / 4] = water->top;
  call[O_EMPTY / 4] = water->empty;
  call[O_FORCE_U / 4] = water->forceU;
  call[O_FORCE_V / 4] = water->forceV;
  call[O_KEEP / 4] = water->keep;
  call[O_CROWD / 4] = water->crowd;
  call[O_FULL / 4] = water->full;
  call[O_WALL_TOP / 4] = water->wallTop;
  call[O_WALL_ROWS / 4] = water->wallRows;
  return fits && water->count > 0 && water->count <= 8192 && water->top >= 0 && water->top < 78 && water->empty >= 0 &&
         water->empty <= 6400 && water->allRims * 20 <= 33104 - 25600;
}

// The numbers that carry the water on from step to step, and the wanderers that
// push it.
template <typename Water>
bool describe(const Water &water, std::int32_t (&motion)[M_WORDS]) {
  bool fits = true;
  const auto put = [&](int offset, float value) { motion[offset / 4] = std::bit_cast<std::int32_t>(value); };
  const auto wanders = [&](int offset, const auto &wander) {
    fits = fits && holds(wander->from, 5) && holds(wander->to, 5) && holds(wander->at, 5);
    motion[offset / 4] = word(wander->from);
    motion[offset / 4 + 1] = word(wander->to);
    motion[offset / 4 + 2] = word(wander->at);
  };

  put(M_PACE, water->pace);
  put(M_TILT, water->tilt);
  put(M_LIFT, water->lift);
  put(M_SWING, water->swing);
  put(M_SWELL, water->swell);
  put(M_CYCLE, water->cycle);
  put(M_BOAT_X, water->boatX);
  put(M_BOAT_VX, water->boatVx);
  put(M_BOAT_Y, water->boatY);
  put(M_BOAT_VY, water->boatVy);
  put(M_ROLL, water->roll);
  put(M_SPIN, water->spin);
  motion[M_SEED / 4] = water->seed;
  motion[M_OFFSET_0 / 4] = water->offset0;
  motion[M_OFFSET_1 / 4] = water->offset1;
  wanders(M_SWAY, water->sway);
  wanders(M_PUSH, water->push);
  wanders(M_PULL, water->pull);
  // The boat stays where the levels beside it are.
  return fits && water->pace >= 1.0f && water->pace <= 3.0f && water->boatX >= 95.0f && water->boatX <= 505.0f;
}

inline float real(std::int32_t bits) { return std::bit_cast<float>(bits); }

// Moves the water on. Returns how many of its passes are done.
template <typename Water>
std::int32_t step(const Water &water, float tilt, float lift) {
  std::int32_t call[O_WORDS] = {};
  std::int32_t motion[M_WORDS] = {};

  if (!describe(water, call) || !describe(water, motion)) return refuse("move the water");
  motion[M_TO_TILT / 4] = std::bit_cast<std::int32_t>(tilt);
  motion[M_TO_LIFT / 4] = std::bit_cast<std::int32_t>(lift);
  ocean_sway(motion, call);
  ocean_scatter(call);
  ocean_solve(call);
  ocean_skim(call);
  ocean_advect(call);
  water->tilt = real(motion[M_TILT / 4]);
  water->lift = real(motion[M_LIFT / 4]);
  water->swing = real(motion[M_SWING / 4]);
  water->swell = real(motion[M_SWELL / 4]);
  water->seed = motion[M_SEED / 4];
  water->empty = (water->top < 2 ? 1 : water->top - 1) * 80;
  water->flights = call[O_FLIGHTS / 4];
  water->top = call[O_TOP / 4];
  return 4;
}

// Works out how deep the water is, what its patterns do, where light falls and
// where the boat goes, for the picture in `frame`.
template <typename Water, typename Frame>
std::int32_t optics(const Water &water, const Frame &frame) {
  std::int32_t call[O_WORDS] = {};
  std::int32_t motion[M_WORDS] = {};
  bool fits = describe(water, call) && describe(water, motion);
  const auto put = [&](int offset, const auto &array, std::size_t count) {
    fits = fits && holds(array, count) && aligned(at(array));
    call[offset / 4] = word(array);
  };

  put(O_GAS, water->gas, 6528);
  put(O_GASSY, water->gassy, 80);
  put(O_TRACKS, water->tracks, 4 * 6400);
  put(O_SUN, water->sun, 80 * 240);
  put(O_BEAM, water->beam, 256);
  put(O_EDGE, water->edge, static_cast<std::size_t>(water->edges));
  put(O_NEAR, water->near, 80);
  put(O_FAR, water->far, 80);
  put(O_HOLLOW, water->hollow, 6400);
  put(O_RAYS, water->rays, 2 * 80 * 240);
  put(O_KERNEL, water->kernel, 128);
  put(O_LEANS, water->leans, 800);
  put(O_STEEP, water->steep, 2048);
  // The planes of the water with the light, then the drops and the bubbles.
  put(O_FRAME, frame, 64 + 20800 + 640 + 64);
  put(O_PEARL_X, water->pearlX, 64);
  put(O_PEARL_Y, water->pearlY, 64);
  put(O_PEARL_R, water->pearlR, 64);
  put(O_PEARL_AGE, water->pearlAge, 64);
  if (!fits || water->top < 2 || water->dry < 0 || water->dry > 80 || water->flights < 0 || water->flights > 256 || water->pearls < 0 ||
      water->pearls > 64 || water->sift < 0 || water->sift >= 488)
    return refuse("light the water");
  call[O_TICK / 4] = water->tick;
  call[O_EDGES / 4] = water->edges;
  call[O_DRY / 4] = water->dry;
  call[O_FLIGHTS / 4] = water->flights;
  call[O_PEARLS / 4] = water->pearls;
  call[O_SIFT / 4] = water->sift;
  call[O_PACE / 4] = motion[M_PACE / 4];
  ocean_turn_over(motion, call);
  ocean_densities(call);
  ocean_distances(call);
  ocean_fields(call);
  ocean_light(call);
  ocean_spray(call);
  ocean_bubbles(call);
  ocean_sail(motion, call);
  water->drops = call[O_DROPS / 4];
  water->pearls = call[O_PEARLS / 4];
  water->sift = call[O_SIFT / 4];
  water->seed = motion[M_SEED / 4];
  water->offset0 = motion[M_OFFSET_0 / 4];
  water->offset1 = motion[M_OFFSET_1 / 4];
  water->cycle = real(motion[M_CYCLE / 4]);
  water->boatX = real(motion[M_BOAT_X / 4]);
  water->boatVx = real(motion[M_BOAT_VX / 4]);
  water->boatY = real(motion[M_BOAT_Y / 4]);
  water->boatVy = real(motion[M_BOAT_VY / 4]);
  water->roll = real(motion[M_ROLL / 4]);
  water->spin = real(motion[M_SPIN / 4]);
  return 4;
}

// Fills in what the passes of the boat need of its brush and its picture.
template <typename Brush, typename Picture>
bool describe(const Brush &brush, const Picture &picture, std::int32_t (&call)[B_WORDS]) {
  call[B_CELLS / 4] = word(brush->cells);
  call[B_NEAR / 4] = word(brush->near);
  call[B_FAR / 4] = word(brush->far);
  call[B_SHARES / 4] = word(brush->shares);
  call[B_COLOR / 4] = word(picture->color);
  call[B_COVER / 4] = word(picture->cover);
  call[B_LEFTS / 4] = word(picture->near);
  call[B_RIGHTS / 4] = word(picture->far);
  call[B_Y0 / 4] = brush->y0;
  call[B_Y1 / 4] = brush->y1;
  return holds(brush->cells, 86 * 84) && holds(brush->near, 84) && holds(brush->far, 84) && holds(brush->shares, 64) &&
         holds(picture->color, 84 * 84) && holds(picture->cover, 84 * 84) && holds(picture->near, 84) && holds(picture->far, 84) &&
         aligned(at(brush->cells)) && aligned(at(picture->cover)) && brush->y0 >= 0 && brush->y1 <= 84;
}

template <typename Brush, typename Picture>
std::int32_t wipe(const Brush &brush, const Picture &picture) {
  std::int32_t call[B_WORDS] = {};

  if (!describe(brush, picture, call)) return refuse("wipe the boat");
  for (int y = 0; y < 84; y++) {
    if (at(picture->near)[y] < 0 || at(picture->far)[y] > 84) return refuse("wipe this boat");
  }
  ocean_boat_wipe(call);
  return 1;
}

template <typename Brush, typename Shape>
std::int32_t outline(const Brush &brush, const Shape &shape, float a, float b, float e, float f) {
  std::int32_t call[B_WORDS] = {};
  const std::size_t contours = itself(shape->ends).size();
  std::int32_t end = 0;

  for (std::size_t n = 0; n < contours; n++) {
    if (at(shape->ends)[n] < end) return refuse("draw this outline");
    end = at(shape->ends)[n];
  }
  if (!holds(shape->points, static_cast<std::size_t>(end) * 2) || !holds(brush->cells, 86 * 84) || !holds(brush->near, 84) ||
      !holds(brush->far, 84))
    return refuse("draw an outline");
  call[B_CELLS / 4] = word(brush->cells);
  call[B_NEAR / 4] = word(brush->near);
  call[B_FAR / 4] = word(brush->far);
  call[B_Y0 / 4] = brush->y0;
  call[B_Y1 / 4] = brush->y1;
  call[B_POINTS / 4] = word(shape->points);
  call[B_ENDS / 4] = word(shape->ends);
  call[B_CONTOURS / 4] = static_cast<std::int32_t>(contours);
  call[B_A / 4] = std::bit_cast<std::int32_t>(a);
  call[B_B / 4] = std::bit_cast<std::int32_t>(b);
  call[B_E / 4] = std::bit_cast<std::int32_t>(e);
  call[B_F / 4] = std::bit_cast<std::int32_t>(f);
  ocean_boat_outline(call);
  brush->y0 = call[B_Y0 / 4];
  brush->y1 = call[B_Y1 / 4];
  return 1;
}

template <typename Brush, typename Picture>
std::int32_t fill(const Brush &brush, const Picture &picture, std::int32_t ink) {
  std::int32_t call[B_WORDS] = {};

  if (!describe(brush, picture, call)) return refuse("fill an outline");
  call[B_INK / 4] = ink;
  ocean_boat_fill(call);
  brush->y0 = call[B_Y0 / 4];
  brush->y1 = call[B_Y1 / 4];
  return 1;
}

// The painter lends its tables to the core that works out the water, which then
// shades some of the rows ahead. A frame that goes there says in these words how
// many, and which tables; it comes back with how many there are and the first.
constexpr std::int32_t kLaidRows = 29;
constexpr std::int32_t kLaidFrom = 30;
constexpr std::int32_t kLoan = 31;
constexpr std::int32_t kTables = 32;
constexpr std::int32_t kAwake = 42;
// The words of one row, and the rows that fit into a frame.
constexpr std::int32_t kRowWords = 592;
constexpr std::int32_t kRowsLent = 28;

// Which loan is good. Tables that are taken back may be gone at any time, so a
// frame from an earlier loan must not lead to them.
inline std::atomic<std::int32_t> loan{1};
inline std::atomic<bool> borrowing{false};

template <typename Shade, typename Frame>
std::int32_t lend(const Shade &shade, const Frame &frame, std::int32_t rows) {
  const auto &face = shade->face;
  const auto &shown = face->shown;
  std::int32_t *words = at(frame);
  bool fits = holds(frame, 64);
  std::int32_t next = kTables;
  const auto put = [&](const auto &array, std::size_t count) {
    fits = fits && holds(array, count);
    if (fits) words[next++] = word(array);
  };

  put(shade->noise, 131072);
  put(face->vignette, 6400);
  put(shown->sun, 80 * 240);
  put(shown->glyph, 65536);
  put(shown->tiles, 80);
  put(shade->depths, 768);
  put(shade->seen, 6400);
  put(shade->lefts, 80);
  put(shade->rights, 80);
  put(shade->lanes, 6480);
  if (!fits || !aligned(at(shade->lanes)) || !aligned(at(face->vignette)) || !aligned(at(shown->sun)) || !aligned(at(shade->seen)))
    return refuse("lend its tables");
  words[kLoan] = loan.load();
  words[kAwake] = shade->awake;
  words[kLaidRows] = rows < 0 ? 0 : rows > kRowsLent ? kRowsLent : rows;
  return words[kLaidRows];
}

// Ends the loan. When it returns, nothing reads the tables any more.
inline std::int32_t reclaim() {
  loan.fetch_add(1);
  while (borrowing.load()) std::this_thread::sleep_for(std::chrono::milliseconds(1));
  return 1;
}

// Shades the first wide rows of the water that `frame` shows, in the memory on
// the chip that the water works in, and lays them by in the frame from word
// `store` on. Returns how many.
template <typename Water, typename Frame>
std::int32_t layBy(const Water &water, const Frame &frame, std::int32_t store) {
  constexpr std::int32_t kWork = 12960;
  constexpr std::int32_t kTones = 12288;
  std::int32_t *words = at(frame);
  std::int32_t rows = words[kLaidRows];
  const std::int32_t first = words[0] < 2 ? 0 : words[0] - 2;

  // Only the memory outside of the chip can be fetched ahead.
#ifdef __XTENSA__
  constexpr std::uintptr_t kOutside = 0x3c000000u, kOutsideEnd = 0x3e000000u;
#else
  constexpr std::uintptr_t kOutside = 0x50000000u, kOutsideEnd = 0x54000000u;
#endif
  const auto place = reinterpret_cast<std::uintptr_t>(words);

  if (rows <= 0) return 0;
  if (place < kOutside || place >= kOutsideEnd || first > 80 || store < 64 || !holds(frame, static_cast<std::size_t>(store + kRowsLent * kRowWords)) || rows > kRowsLent ||
      !holds(water->chip, (kWork + kTones + 80) / 2) || !aligned(words + store) || !aligned(at(water->chip)))
    return refuse("shade ahead");
  borrowing.store(true);
  if (loan.load() != words[kLoan]) {
    borrowing.store(false);
    return 0;
  }

  auto *memory = reinterpret_cast<std::uint8_t *>(at(water->chip));
  const auto table = [&](int n) { return reinterpret_cast<const void *>(static_cast<std::intptr_t>(words[kTables + n])); };
  OceanStrip strip{};

  strip.work = memory;
  strip.tones = memory + kWork;
  strip.calm = memory + kWork + kTones;
  strip.constants = ocean_paint_constants;
  strip.frame = words;
  strip.noise = table(0);
  strip.vignette = table(1);
  strip.sun = table(2);
  strip.glyph = table(3);
  strip.tiles = table(4);
  strip.depths = table(5);
  strip.seen = table(6);
  strip.lefts = table(7);
  strip.rights = table(8);
  // What the painter keeps behind its lanes stays as it is.
  const std::uint32_t laid = ocean_lay_by(&strip, first, rows, words + store, static_cast<const std::uint8_t *>(table(9)) + 10080,
                                          words[kAwake]);

  borrowing.store(false);
  words[kLaidFrom] = static_cast<std::int32_t>(laid & 0xffffu);
  return static_cast<std::int32_t>(laid >> 16);
}

// Fits rows [y, y + rows) of a display to the picture, or to the one before it
// where the water rested.
template <typename Lens, typename Picture, typename Older, typename Pixels>
std::int32_t lens(const Lens &lens, const Picture &picture, const Older &older, const Pixels &out, std::int32_t y, std::int32_t rows) {
  constexpr std::int32_t kSize = 466;
  // As pixelsAt and changedAt in lens.ts.
  constexpr std::int32_t kPixels = 64, kChanged = 32;
  const std::int32_t width = lens->width;
  const std::size_t columns = static_cast<std::size_t>(width);

  if (width < 2 || width > 1024 || y < 0 || rows < 1 || y + rows > width || out.size() < static_cast<std::size_t>(rows * width) ||
      !holds(picture, kPixels + kSize * kSize / 2) || !holds(older, kPixels + kSize * kSize / 2) || !holds(lens->line, kSize) ||
      !holds(lens->before, columns) || !holds(lens->share, columns) || !holds(lens->near, columns))
    return refuse("fit the picture");
  const std::int32_t *before = at(lens->before);
  const std::int32_t *share = at(lens->share);
  const std::int32_t *near = at(lens->near);
  const std::int32_t *words = at(picture);

  // They only grow, so the ends speak for all of them.
  if (before[0] < 0 || before[width - 1] > kSize - 2) return refuse("fit so much of the picture");
  for (std::int32_t n = 0; n < rows; n++) {
    const std::int32_t row = y + n;
    const std::int32_t above = before[row];
    const bool resting = above >= words[kChanged + 1] && above < words[kChanged + 2];
    const std::int32_t *pixels = (resting ? at(older) : words) + kPixels;

    if (near[row] < 0 || near[row] * 2 >= width || share[row] < 0 || share[row] > 32) return refuse("fit a row");
    const OceanLens call = {
        reinterpret_cast<const std::uint16_t *>(pixels) + above * kSize,
        at(out) + n * width,
        at(lens->line),
        before,
        share,
        near[row],
        width,
        share[row],
    };

    ocean_lens(&call);
  }
  return rows;
}

// Paints rows [y, y + rows) of the face.
template <typename Shade, typename Pixels>
std::int32_t paint(const Shade &shade, const Pixels &out, std::int32_t y, std::int32_t rows, std::int32_t boat, std::int32_t drops,
                   std::int32_t pearls, std::int32_t store) {
  constexpr std::int32_t kSize = 466;
  const auto &face = shade->face;
  const auto &shown = face->shown;
  const auto &frame = shade->frame;

  if (y < 0 || rows < 1 || y + rows > kSize || out.size() < static_cast<std::size_t>(rows * kSize) || !holds(shade->lanes, 6480) ||
      !holds(shade->tones, 6144) || !holds(shade->noise, 131072) || !holds(shade->depths, 768) || !holds(shade->seen, 6400) ||
      !holds(shade->lefts, 80) || !holds(shade->rights, 80) || !holds(shade->calm, 80) || !holds(shade->first, 64) ||
      !holds(face->vignette, 6400) || !holds(face->ground, kSize * kSize) || !holds(face->markRow, kSize + 1) ||
      !holds(face->second, 110 * 44) || !holds(face->glass, 2048) || !holds(shown->sun, 80 * 240) || !holds(shown->glyph, 65536) ||
      !holds(shown->tiles, 80) || !holds(shown->picture, kSize * 164))
    return refuse("paint this face");
  // The planes of the water, up to 640 drops, the bubbles, then the boat.
  if (drops < 64 + 17600 || pearls < drops || boat < pearls || !holds(frame, static_cast<std::size_t>(boat) + 84 * 84 + 258))
    return refuse("paint this frame");
  const std::int32_t *words = at(frame);
  const std::int32_t top = words[0], sprays = words[7], bubbles = words[8];

  if (top < 0 || top > 80 || sprays < 0 || sprays > pearls - drops || bubbles < 0 || bubbles > boat - pearls ||
      !holds(shade->next, static_cast<std::size_t>(sprays + bubbles)) ||
      !holds(face->marks, static_cast<std::size_t>(at(face->markRow)[y + rows])))
    return refuse("paint these drops");
  unsigned crooked = (reinterpret_cast<std::uintptr_t>(out.data()) & 3u) != 0;

  for (const void *array : {static_cast<const void *>(at(shade->lanes)), static_cast<const void *>(at(shade->tones)),
                            static_cast<const void *>(words), static_cast<const void *>(at(face->vignette)),
                            static_cast<const void *>(at(shown->sun)), static_cast<const void *>(at(shade->seen))})
    crooked = crooked * 2 + !aligned(array);
  if (crooked != 0) return refuse("paint what is not aligned", crooked);
  // Rows that were shaded ahead show the numerals of the minute they were lent in.
  const std::int32_t laid = words[kLaidRows], from = words[kLaidFrom];
  const bool good = laid > 0 && laid <= kRowsLent && from >= 0 && store >= 64 && words[kTables + 3] == word(shown->glyph) &&
                    holds(frame, static_cast<std::size_t>(store + laid * kRowWords)) && aligned(words + store);
  const OceanStrip strip{const_cast<std::uint16_t *>(out.data()),
                         y,
                         rows,
                         y != shade->follow,
                         at(shade->lanes),
                         at(shade->tones),
                         ocean_paint_constants,
                         words,
                         at(shade->noise),
                         at(face->vignette),
                         at(shown->sun),
                         at(shown->glyph),
                         at(shown->tiles),
                         at(face->ground),
                         at(shown->picture),
                         at(face->marks),
                         at(face->markRow),
                         at(face->second),
                         at(shade->depths),
                         at(shade->seen),
                         at(shade->lefts),
                         at(shade->rights),
                         at(shade->calm),
                         at(shade->first),
                         at(shade->next),
                         at(face->glass),
                         shade->dotX,
                         shade->dotY,
                         boat * 4,
                         drops * 4,
                         pearls * 4,
                         words + store,
                         from,
                         good ? laid : 0};

  ocean_paint(&strip);
  return rows;
}

}  // namespace gea::host::ocean_native

#endif
