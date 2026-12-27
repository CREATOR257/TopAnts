import {
  FOOD_HOTSPOT_RADIUS,
  type FoodHotspotKind,
} from "@openfront/engine-lib/FoodHotspots";
import { DynamicInstanceBuffer } from "../DynamicBuffer";
import fragment from "../shaders/food-hotspot/food-hotspot.frag.glsl?raw";
import vertex from "../shaders/food-hotspot/food-hotspot.vert.glsl?raw";
import { renderDpr } from "../utils/Dpr";
import { createProgram } from "../utils/GlUtils";

export interface FoodHotspotMarker {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly kind: FoodHotspotKind;
}

const KIND: Record<FoodHotspotKind, number> = { nectar: 0, fruit: 1, wood: 2 };

/** Sparse map objectives, uploaded once. Range previews share the same draw. */
export class FoodHotspotPass {
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly quad: WebGLBuffer;
  private readonly instances: DynamicInstanceBuffer;
  private readonly camera: WebGLUniformLocation;
  private readonly iconRadius: WebGLUniformLocation;
  private readonly rangeRadius: WebGLUniformLocation;
  private readonly pixelWidth: WebGLUniformLocation;
  private readonly focus: WebGLUniformLocation;
  private readonly showRanges: WebGLUniformLocation;
  private count = 0;
  private focusID = -1;
  private ranges = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, vertex, fragment, "FoodHotspotPass");
    this.camera = gl.getUniformLocation(this.program, "uCamera")!;
    this.iconRadius = gl.getUniformLocation(this.program, "uIconRadius")!;
    this.rangeRadius = gl.getUniformLocation(this.program, "uRangeRadius")!;
    this.pixelWidth = gl.getUniformLocation(this.program, "uPixelWidth")!;
    this.focus = gl.getUniformLocation(this.program, "uFocus")!;
    this.showRanges = gl.getUniformLocation(this.program, "uShowRanges")!;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.instances = new DynamicInstanceBuffer(gl, gl.createBuffer()!, 16, 4);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
  }

  update(markers: readonly FoodHotspotMarker[]): void {
    this.count = markers.length;
    if (this.count === 0) return;
    this.instances.ensureCapacity(this.count);
    const data = this.instances.float32;
    for (let i = 0; i < markers.length; i++) {
      const marker = markers[i];
      data.set(
        [marker.x + 0.5, marker.y + 0.5, KIND[marker.kind], marker.id],
        i * 4,
      );
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, this.count * 4);
  }

  setFocus(id: number | null, showRanges: boolean): void {
    this.focusID = id ?? -1;
    this.ranges = showRanges;
  }

  draw(camera: Float32Array, zoom: number): void {
    if (this.count === 0 || zoom <= 0) return;
    const gl = this.gl;
    const worldPixel = renderDpr() / zoom;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.camera, false, camera);
    gl.uniform1f(this.iconRadius, 9 * worldPixel);
    gl.uniform1f(this.rangeRadius, FOOD_HOTSPOT_RADIUS);
    gl.uniform1f(this.pixelWidth, worldPixel);
    gl.uniform1f(this.focus, this.focusID);
    gl.uniform1i(this.showRanges, this.ranges ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    this.instances.dispose();
    this.gl.deleteBuffer(this.quad);
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteProgram(this.program);
  }
}
