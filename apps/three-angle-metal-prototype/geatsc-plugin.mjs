// The ANGLE/Metal host functions this prototype calls (src/angleHost.ts
// declares their TypeScript signatures). Each maps to its C symbol, whose
// extern declaration is emitted ahead of the first use.
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfigFromFile } from 'vite'
import { inertPluginInstance } from '@geastack/compiler/plugin'

const HOST_FUNCTIONS = {
  angleHostAttach: 'gea_three_angle_host_attach',
  angleHostCreateAnimatedMeshScene: 'gea_three_angle_host_create_animated_mesh_scene',
  angleHostCreateLittlestTokyoScene: 'gea_three_angle_host_create_littlest_tokyo_scene',
  angleHostCreateMeshBuffer: 'gea_three_angle_host_create_mesh_buffer',
  angleHostCreateMeshScene: 'gea_three_angle_host_create_mesh_scene',
  angleHostCreateTexture: 'gea_three_angle_host_create_texture',
  angleHostCreateTexturedMeshBuffer: 'gea_three_angle_host_create_textured_mesh_buffer',
  angleHostRenderMeshBuffer: 'gea_three_angle_host_render_mesh_buffer',
  angleHostRenderMeshBufferPart: 'gea_three_angle_host_render_mesh_buffer_part',
  angleHostRenderMeshScene: 'gea_three_angle_host_render_mesh_scene',
  angleHostSmokeLog: 'gea_three_angle_smoke_log',
  angleHostSyncSize: 'gea_three_angle_host_sync_size',
}

const EXTERN_DECLARATIONS = {
  gea_three_angle_host_attach: [
    '#include "gea/apple/native_bridge.h"',
    'extern "C" bool gea_three_angle_host_attach(gea::apple::AppKit::NSView view, double width, double height, double devicePixelRatio);',
  ],
  gea_three_angle_host_create_animated_mesh_scene: [
    'extern "C" double gea_three_angle_host_create_animated_mesh_scene(double demoCode, const std::vector<float> &meshBufferHandles, const std::vector<float> &meshBufferNodeIndices, const std::vector<float> &nodeParentIndices, const std::vector<float> &nodeTrsModes, const std::vector<float> &nodeBaseMatrices, const std::vector<float> &nodeBaseTranslations, const std::vector<float> &nodeBaseRotations, const std::vector<float> &nodeBaseScales, const std::vector<float> &modelMatrix, const std::vector<float> &animationChannelNodeIndices, const std::vector<float> &animationChannelPathCodes, const std::vector<float> &animationChannelInputOffsets, const std::vector<float> &animationChannelInputCounts, const std::vector<float> &animationChannelOutputOffsets, const std::vector<float> &animationTimes, const std::vector<float> &animationValues, double animationDuration);',
  ],
  gea_three_angle_host_create_littlest_tokyo_scene: [
    'extern "C" double gea_three_angle_host_create_littlest_tokyo_scene(double demoCode, std::string scenePath);',
  ],
  gea_three_angle_host_create_mesh_buffer: [
    '#include <vector>',
    'extern "C" double gea_three_angle_host_create_mesh_buffer(double demoCode, double materialCode, double materialColor, const std::vector<float> &positions, const std::vector<float> &normals, const std::vector<float> &indices, const std::vector<float> &colors);',
  ],
  gea_three_angle_host_create_mesh_scene: [
    'extern "C" double gea_three_angle_host_create_mesh_scene(double demoCode, const std::vector<float> &meshBufferHandles);',
  ],
  gea_three_angle_host_create_texture: [
    'extern "C" double gea_three_angle_host_create_texture(std::string imagePath);',
  ],
  gea_three_angle_host_create_textured_mesh_buffer: [
    'extern "C" double gea_three_angle_host_create_textured_mesh_buffer(double demoCode, double materialCode, double materialColor, const std::vector<float> &positions, const std::vector<float> &normals, const std::vector<float> &indices, const std::vector<float> &colors, const std::vector<float> &uv0s, const std::vector<float> &uv1s, double textureHandle, double metallicRoughnessTextureHandle, double occlusionTextureHandle, double emissiveTextureHandle, double baseColorTexCoord, double metallicRoughnessTexCoord, double occlusionTexCoord, double emissiveTexCoord, double metallicFactor, double roughnessFactor, double occlusionStrength, double emissiveR, double emissiveG, double emissiveB, double sideMode, double alphaMode, double alphaCutoff, double alphaFactor);',
  ],
  gea_three_angle_host_render_mesh_buffer: [
    'extern "C" void gea_three_angle_host_render_mesh_buffer(double handle, double demoCode, double materialCode, double materialColor, double backgroundColor, double cameraFov, double cameraAspect, double cameraNear, double cameraFar, double cameraX, double cameraY, double cameraZ, double cameraLookAtX, double cameraLookAtY, double cameraLookAtZ, double rotationX, double rotationY, double rotationZ, double timestampMs);',
  ],
  gea_three_angle_host_render_mesh_buffer_part: [
    'extern "C" void gea_three_angle_host_render_mesh_buffer_part(double handle, double demoCode, double materialCode, double materialColor, double backgroundColor, double cameraFov, double cameraAspect, double cameraNear, double cameraFar, double cameraX, double cameraY, double cameraZ, double cameraLookAtX, double cameraLookAtY, double cameraLookAtZ, double rotationX, double rotationY, double rotationZ, double timestampMs, bool clearFrame, bool swapFrame);',
  ],
  gea_three_angle_host_render_mesh_scene: [
    'extern "C" void gea_three_angle_host_render_mesh_scene(double sceneHandle, double demoCode, double materialCode, double materialColor, double backgroundColor, double cameraFov, double cameraAspect, double cameraNear, double cameraFar, double cameraX, double cameraY, double cameraZ, double cameraLookAtX, double cameraLookAtY, double cameraLookAtZ, double rotationX, double rotationY, double rotationZ, double timestampMs);',
  ],
  gea_three_angle_smoke_log: [
    'extern "C" void gea_three_angle_smoke_log(std::string message);',
  ],
  gea_three_angle_host_sync_size: [
    'extern "C" double gea_three_angle_host_sync_size(double fallbackAspect);',
  ],
}

// A source-only compile has no Vite module graph. Reuse the production
// scene transform so the compiler sees the same mesh data in both paths.
const root = dirname(fileURLToPath(import.meta.url))
const loaded = await loadConfigFromFile(
  { command: 'build', mode: 'production' },
  resolve(root, 'vite.config.ts'), root, 'silent', undefined, 'runner',
)
const scene = loaded?.config.plugins.find(plugin => plugin.name === 'three-scene-jsx')
if (!scene) throw new Error('Missing three-scene-jsx transform')

export default {
  name: 'three-angle-metal-host',
  instantiate() {
    return {
      ...inertPluginInstance,
      transformSource({ fileName, text }) {
        const path = relative(resolve(root, 'src'), fileName)
        if (isAbsolute(path) || path.startsWith('..' + sep) || !path.endsWith('.tsx')) return null
        return scene.transform(text, fileName)?.code ?? null
      },
      capabilities: {
        ...inertPluginInstance.capabilities,
        hostFunctions: new Map(Object.entries(HOST_FUNCTIONS)),
        hostPreambles: new Map(Object.entries(EXTERN_DECLARATIONS)),
      },
    }
  },
}
