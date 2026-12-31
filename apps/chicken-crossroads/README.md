# Chicken Crossroads

Hop through six lanes of moving cars and reach the checkered strip. The grassy median is safe. Use the arrow keys or WASD to move one square. R returns to the start and keeps the best row for this session.

## macOS

Use sibling Apple, Core, compiler and gea-threejs checkouts with their dependencies installed. The build needs Node with experimental FFI, CMake, Xcode and the Gea CLI. The store tests use Node with tsx. From this directory run

```sh
npm test
npm run check
gea build --target macos
open "dist/macos/chicken-crossroads/Chicken Crossroads.app"
```

With `geaThreejs` enabled, Core registers the canvas bindings and the macOS target builds and links Metal. The target bundles the shader pack and the Inter license before signing.

The scene uses r187 geometry and Lambert materials. The World component mounts one Metal canvas. Score, Result and Controls use Gea components and CSS. GameStore owns input, movement, collision detection, scoring and the win condition. The scene and HUD read the same store.
