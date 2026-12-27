#pragma once

// The Ocean's second engine: the code in the assembly files beside this one
// instead of the compiled passes. Everything is checked here, because assembly
// checks nothing: a call that could go wrong does nothing, and says so.

#include <cstdint>

#include "ocean_chip.h"

namespace gea::host::ocean_native {

// What the board says about the corners of its display: -1 for a round one, the
// radius of rounded ones in its pixels, or 0 where it says nothing.
inline std::int32_t corners() {
#if defined(GEA_EMBEDDED_DISPLAY_ROUND) && GEA_EMBEDDED_DISPLAY_ROUND
  return -1;
#elif defined(GEA_EMBEDDED_DISPLAY_CORNER_RADIUS)
  return GEA_EMBEDDED_DISPLAY_CORNER_RADIUS;
#else
  return 0;
#endif
}

}  // namespace gea::host::ocean_native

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

}  // namespace gea::host::ocean_native

#else

#include <algorithm>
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
  std::int32_t reach;
  std::int32_t stride;
  std::int32_t low;
  std::int32_t high;
  // The cells of the water, then where things are in the picture.
  std::int32_t across;
  std::int32_t down;
  std::int32_t cells;
  std::int32_t half;
  std::int32_t band;
  std::int32_t secondTop;
  std::int32_t secondLeft;
  std::int32_t twiceX;
  std::int32_t twiceY;
};

// Where a row of the first watch's round glass ends, as ocean_dial counts, and
// what stands for a glass that shows all of every row.
constexpr std::int32_t kRoundReach = 219024;
constexpr std::int32_t kWholeReach = 0x3fffffff;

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

// The grids the assembly is written for: rows of whole vectors, no more cells
// than its masks reach.
inline bool gridFits(std::int32_t across, std::int32_t down, std::int32_t cells) {
  return across >= 32 && across <= 80 && (across & 15) == 0 && down >= 32 && down <= 86 && (down & 1) == 0 && cells == across * down;
}

// The lanes `chip` has, as water.ts works them out.
inline std::size_t chipLanes(std::int32_t across, std::int32_t cells) {
  return static_cast<std::size_t>(cells > 6500 ? 3 * cells + across + 1024 : std::max<std::int32_t>(16640, 2 * cells + 3752));
}

// The arrays of water.ts, where ocean_water.h wants them.
template <typename Water>
bool describe(const Water &water, std::int32_t (&call)[O_WORDS]) {
  bool fits = gridFits(water->across, water->down, water->cells);
  const auto put = [&](int offset, const auto &array, std::size_t count) {
    fits = fits && holds(array, count);
    call[offset / 4] = static_cast<std::int32_t>(reinterpret_cast<std::intptr_t>(at(array)));
  };
  if (!fits) return false;
  const std::int32_t across = water->across, down = water->down;
  const std::size_t kCells = static_cast<std::size_t>(water->cells);
  const std::size_t kAcross = static_cast<std::size_t>(across), kDown = static_cast<std::size_t>(down);

  put(O_X, water->x, 8192);
  put(O_Y, water->y, 8192);
  put(O_U, water->u, 8192);
  put(O_V, water->v, 8192);
  put(O_FOAM, water->foam, 8192);
  put(O_CHIP, water->chip, chipLanes(across, water->cells));
  put(O_GRID, water->grid, 8320 + 5 * kCells);
  put(O_FACE_U, water->faceU, 8320);
  put(O_FACE_V, water->faceV, 8320);
  put(O_BASE_U, water->baseU, kCells);
  put(O_BASE_V, water->baseV, kCells);
  put(O_SHARE, water->share, 2048);
  put(O_FACE_X, water->faceX, kCells + kAcross);
  put(O_FACE_Y, water->faceY, kCells + kAcross);
  put(O_ROOM, water->room, kCells);
  put(O_AIR, water->air, 8320);
  put(O_FOAMY, water->foamy, 128);
  put(O_RAMP, water->ramp, kAcross);
  put(O_WIND, water->wind, kAcross);
  put(O_RIMS, water->rims, 4096);
  put(O_RIM_ROWS, water->rimRows, 2 * kDown);
  put(O_SHORE, water->shore, static_cast<std::size_t>(water->shores));
  put(O_SHORE_ROWS, water->shoreRows, 2 * kDown);
  put(O_WHOLE, water->whole, 2 * kDown);
  put(O_SURFACE, water->surface, kAcross);
  put(O_BOTTOM, water->bottom, kAcross);
  put(O_SKIN, water->skin, kAcross);
  put(O_WALL, water->wall, static_cast<std::size_t>(water->wallRows) * 256);
  put(O_FLYING, water->flying, 256);
  for (int offset : {O_X, O_Y, O_U, O_V, O_FOAM, O_CHIP, O_GRID, O_FACE_U, O_FACE_V, O_BASE_U, O_BASE_V, O_AIR, O_RAMP, O_WIND, O_FACE_X,
                     O_FACE_Y})
    fits = fits && (call[offset / 4] & 15) == 0;
  call[O_ACROSS / 4] = across;
  call[O_DOWN / 4] = down;
  call[O_CELLS / 4] = water->cells;
  call[O_CENTER_X / 4] = water->centerX;
  call[O_CENTER_Y / 4] = water->centerY;
  call[O_SHOVE_TOP / 4] = water->shoveTop;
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
  put(O_CHORDS, water->chords, 20);
  call[O_CORE_X / 4] = water->coreX;
  call[O_CORE_Y / 4] = water->coreY;
  call[O_RADIUS / 4] = water->radius;
  call[O_PER_RADIUS / 4] = std::bit_cast<std::int32_t>(static_cast<float>(water->perRadius));
  call[O_PEARL_BOX_X / 4] = std::bit_cast<std::int32_t>(static_cast<float>(water->pearlBoxX));
  call[O_PEARL_BOX_Y / 4] = std::bit_cast<std::int32_t>(static_cast<float>(water->pearlBoxY));
  call[O_PEARL_REACH / 4] = std::bit_cast<std::int32_t>(static_cast<float>(water->pearlReach));
  // The box and the corners together reach no further than the grid does, and
  // its middle is no more than a cell from the middle of the cells.
  fits = fits && water->coreX >= 0 && water->coreY >= 0 && water->radius >= 3400 && water->coreX + water->radius <= across * 256 - 580 &&
         water->coreY + water->radius <= down * 256 - 580 && water->centerX >= across * 256 - 512 && water->centerX <= across * 256 + 512 &&
         water->centerY >= down * 256 - 512 && water->centerY <= down * 256 + 512 && water->shoveTop >= 0 && water->shoveTop < down;
  return fits && water->count > 0 && water->count <= 8192 && water->top >= 0 && water->top < down - 2 && water->empty >= 0 &&
         water->empty <= water->cells &&
         static_cast<std::size_t>(water->allRims) * 20 + 4 * kCells <= 2 * chipLanes(across, water->cells);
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
  put(M_HOME, water->home);
  put(M_PORT, water->port);
  put(M_STARBOARD, water->starboard);
  motion[M_SEED / 4] = water->seed;
  motion[M_OFFSET_0 / 4] = water->offset0;
  motion[M_OFFSET_1 / 4] = water->offset1;
  wanders(M_SWAY, water->sway);
  wanders(M_PUSH, water->push);
  wanders(M_PULL, water->pull);
  // The boat stays where the levels beside it are: 34 of the dial's units on
  // either side of it, and 7.725 of them to a cell.
  const float far = static_cast<float>(water->across - 2) * 7.725f - 34.0f;

  return fits && water->pace >= 1.0f && water->pace <= 3.0f && water->boatX >= 40.0f && water->boatX <= far && water->port >= 40.0f &&
         water->starboard <= far && water->port < water->starboard;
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
  water->empty = (water->top < 2 ? 1 : water->top - 1) * water->across;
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

  const std::size_t kCells = fits ? static_cast<std::size_t>(water->cells) : 0;
  const std::size_t kDown = fits ? static_cast<std::size_t>(water->down) : 0;

  put(O_GAS, water->gas, kCells + 128);
  put(O_GASSY, water->gassy, kDown);
  put(O_TRACKS, water->tracks, 4 * kCells);
  put(O_SUN, water->sun, 3 * kCells);
  put(O_BEAM, water->beam, 256);
  put(O_EDGE, water->edge, static_cast<std::size_t>(water->edges));
  put(O_LEFTS, water->lefts, kDown);
  put(O_RIGHTS, water->rights, kDown);
  put(O_HOLLOW, water->hollow, kCells);
  put(O_RAYS, water->rays, 6 * kCells);
  put(O_KERNEL, water->kernel, 128);
  put(O_LEANS, water->leans, 800);
  put(O_STEEP, water->steep, 2048);
  // The planes of the water with the light, then the drops and the bubbles.
  put(O_FRAME, frame, 64 + 13 * kCells / 4 + 640 + 64);
  put(O_PEARL_X, water->pearlX, 64);
  put(O_PEARL_Y, water->pearlY, 64);
  put(O_PEARL_R, water->pearlR, 64);
  put(O_PEARL_AGE, water->pearlAge, 64);
  if (!fits || water->shaftEnd != (3 * water->across - 5) * 256 || water->top < 2 || water->dry < 0 || water->dry > water->down || water->flights < 0 || water->flights > 256 || water->pearls < 0 ||
      water->pearls > 64 || water->sift < 0 || water->sift >= 488)
    return refuse("light the water");
  call[O_TICK / 4] = water->tick;
  call[O_SHAFT_END / 4] = water->shaftEnd;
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
  call[B_NEAR / 4] = word(brush->lefts);
  call[B_FAR / 4] = word(brush->rights);
  call[B_SHARES / 4] = word(brush->shares);
  call[B_COLOR / 4] = word(picture->color);
  call[B_COVER / 4] = word(picture->cover);
  call[B_LEFTS / 4] = word(picture->lefts);
  call[B_RIGHTS / 4] = word(picture->rights);
  call[B_Y0 / 4] = brush->y0;
  call[B_Y1 / 4] = brush->y1;
  return holds(brush->cells, 86 * 84) && holds(brush->lefts, 84) && holds(brush->rights, 84) && holds(brush->shares, 64) &&
         holds(picture->color, 84 * 84) && holds(picture->cover, 84 * 84) && holds(picture->lefts, 84) && holds(picture->rights, 84) &&
         aligned(at(brush->cells)) && aligned(at(picture->cover)) && brush->y0 >= 0 && brush->y1 <= 84;
}

template <typename Brush, typename Picture>
std::int32_t wipe(const Brush &brush, const Picture &picture) {
  std::int32_t call[B_WORDS] = {};

  if (!describe(brush, picture, call)) return refuse("wipe the boat");
  for (int y = 0; y < 84; y++) {
    if (at(picture->lefts)[y] < 0 || at(picture->rights)[y] > 84) return refuse("wipe this boat");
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
  if (!holds(shape->points, static_cast<std::size_t>(end) * 2) || !holds(brush->cells, 86 * 84) || !holds(brush->lefts, 84) ||
      !holds(brush->rights, 84))
    return refuse("draw an outline");
  call[B_CELLS / 4] = word(brush->cells);
  call[B_NEAR / 4] = word(brush->lefts);
  call[B_FAR / 4] = word(brush->rights);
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

  fits = fits && gridFits(shade->across, shade->down, shade->cells);
  const std::size_t cells = fits ? static_cast<std::size_t>(shade->cells) : 0;
  const std::size_t down = fits ? static_cast<std::size_t>(shade->down) : 0;

  put(shade->noise, 131072);
  put(face->vignette, cells);
  put(shown->sun, 3 * cells);
  put(shown->glyph, 256 * (3 * down + 16));
  put(shown->tiles, down);
  put(shade->depths, 768);
  put(shade->seen, cells);
  put(shade->lefts, down);
  put(shade->rights, down);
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
  if (!gridFits(water->across, water->down, water->cells) || place < kOutside || place >= kOutsideEnd || first > water->down || store < 64 ||
      !holds(frame, 64 + 13 * static_cast<std::size_t>(water->cells) / 4) || !holds(frame, static_cast<std::size_t>(store + kRowsLent * kRowWords)) || rows > kRowsLent ||
      !holds(water->chip, (kWork + kTones + 96) / 2) || !aligned(words + store) || !aligned(at(water->chip)))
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
  strip.reach = water->bezel->first ? kRoundReach : kWholeReach;
  // Seven pixels less on either side than six for each cell.
  strip.half = 3 * water->across - 7;
  strip.stride = 4 * strip.half;
  strip.low = 0;
  strip.high = strip.half;
  strip.across = water->across;
  strip.down = water->down;
  strip.cells = water->cells;
  // What the painter keeps behind its lanes stays as it is.
  const std::uint32_t laid = ocean_lay_by(&strip, first, rows, words + store, static_cast<const std::uint8_t *>(table(9)) + 10080,
                                          words[kAwake]);

  borrowing.store(false);
  words[kLaidFrom] = static_cast<std::int32_t>(laid & 0xffffu);
  return static_cast<std::int32_t>(laid >> 16);
}

// Paints rows [y, y + rows) of the face.
template <typename Shade, typename Pixels>
std::int32_t paint(const Shade &shade, const Pixels &out, std::int32_t y, std::int32_t rows, std::int32_t boat, std::int32_t drops,
                   std::int32_t pearls, std::int32_t store, std::int32_t origin) {
  const auto &face = shade->face;
  const auto &shown = face->shown;
  const auto &frame = shade->frame;
  // The rows of `out` hold the pairs from `low` up to `high` of the picture's,
  // which start `shift` pixels before the row does.
  const std::int32_t stride = shade->stride, shift = shade->shift, low = shade->low, high = shade->high;
  // The picture: six pixels for each cell, less seven on every side.
  const std::int32_t wide = face->wide, tall = face->tall, across = shade->across, down = shade->down;
  const std::int32_t secondLeft = face->secondLeft, secondTop = face->secondTop, band = face->bandTop;

  if (!gridFits(across, down, shade->cells) || wide != 6 * across - 14 || tall != 6 * down - 14 || face->half * 2 != wide)
    return refuse("paint a picture of this size");
  const std::size_t cells = static_cast<std::size_t>(shade->cells), lines = static_cast<std::size_t>(tall), columns = static_cast<std::size_t>(wide);
  const std::size_t deep = static_cast<std::size_t>(down);

  if (stride < 2 || (stride & 1) != 0 || (shift & 1) != 0 || low < 0 || (low & 1) != 0 || low >= high || high > wide / 2 || low * 2 < shift ||
      high * 2 > shift + stride || origin < 0 || (origin & 1) != 0)
    return refuse("paint rows like these");
  // The seconds are painted in whole vectors, eight pixels to spare on either
  // side of their 110.
  if (band < 0 || band + 164 > tall || secondTop < 0 || secondTop + 44 > tall || secondLeft - shift < 8 || secondLeft - shift + 128 > stride)
    return refuse("paint a dial like this");
  if (y < 0 || rows < 1 || y + rows > tall || out.size() < static_cast<std::size_t>(origin) + static_cast<std::size_t>(rows) * stride ||
      !holds(shade->lanes, 6480) ||
      !holds(shade->tones, 6144) || !holds(shade->noise, 131072) || !holds(shade->depths, 768) || !holds(shade->seen, cells) ||
      !holds(shade->lefts, deep) || !holds(shade->rights, deep) || !holds(shade->calm, deep) || !holds(shade->first, 64) ||
      !holds(face->vignette, cells) || !holds(face->ground, columns * lines) || !holds(face->markRow, lines + 1) ||
      !holds(face->second, 110 * 44) || !holds(face->glass, 2048) || !holds(shown->sun, 3 * cells) ||
      !holds(shown->glyph, 256 * (3 * deep + 16)) ||
      !holds(shown->tiles, deep) || !holds(shown->picture, columns * 164))
    return refuse("paint this face");
  // The planes of the water, up to 640 drops, the bubbles, then the boat.
  if (drops < 64 + 13 * shade->cells / 4 || pearls < drops || boat < pearls || !holds(frame, static_cast<std::size_t>(boat) + 84 * 84 + 258))
    return refuse("paint this frame");
  const std::int32_t *words = at(frame);
  const std::int32_t top = words[0], sprays = words[7], bubbles = words[8];

  if (top < 0 || top > down || sprays < 0 || sprays > pearls - drops || bubbles < 0 || bubbles > boat - pearls ||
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
  // Where the first column of the picture would be: nothing is written there
  // unless the row holds it.
  const OceanStrip strip{reinterpret_cast<std::uint16_t *>(reinterpret_cast<std::uintptr_t>(out.data()) +
                                                           static_cast<std::intptr_t>(origin - shift) * 2),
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
                         good ? laid : 0,
                         face->bezel->first ? kRoundReach : kWholeReach,
                         stride * 2,
                         low,
                         high,
                         across,
                         down,
                         shade->cells,
                         face->half,
                         band,
                         secondTop,
                         secondLeft,
                         face->bezel->twiceX,
                         face->bezel->twiceY};

  ocean_paint(&strip);
  return rows;
}

}  // namespace gea::host::ocean_native

#endif
