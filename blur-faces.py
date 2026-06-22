import cv2
import sys
import os
import numpy as np

def blur_faces(input_path, output_path, scale_factor=1.1, min_neighbors=5, blur_strength=51):
    """Detect and blur faces in a video."""

    # Load face detector
    cascade_path = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
    face_cascade = cv2.CascadeClassifier(cascade_path)

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        print(f"Error: Cannot open {input_path}")
        sys.exit(1)

    fps = cap.get(cv2.CAP_PROP_FPS)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))

    frame_count = 0
    faces_found = 0

    print(f"Processing: {os.path.basename(input_path)}")
    print(f"Resolution: {width}x{height}, FPS: {fps:.0f}, Frames: {total_frames}")

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_count += 1

        # Convert to grayscale for detection
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

        # Detect faces
        faces = face_cascade.detectMultiScale(
            gray,
            scaleFactor=scale_factor,
            minNeighbors=min_neighbors,
            minSize=(30, 30)
        )

        # Blur each detected face
        for (x, y, w, h) in faces:
            # Expand region slightly for better coverage
            pad = int(w * 0.2)
            x1 = max(0, x - pad)
            y1 = max(0, y - pad)
            x2 = min(width, x + w + pad)
            y2 = min(height, y + h + pad)

            roi = frame[y1:y2, x1:x2]
            # Apply strong Gaussian blur (mosaic effect)
            blurred = cv2.GaussianBlur(roi, (blur_strength, blur_strength), 30)
            frame[y1:y2, x1:x2] = blurred
            faces_found += 1

        out.write(frame)

        # Progress every 100 frames
        if frame_count % 100 == 0:
            pct = (frame_count / total_frames * 100) if total_frames > 0 else 0
            print(f"  {pct:.0f}% ({frame_count}/{total_frames} frames, {faces_found} faces blurred)")

    cap.release()
    out.release()

    print(f"Done! {frame_count} frames processed, {faces_found} face instances blurred")
    print(f"Output: {output_path}")

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: python blur-faces.py <input.mp4> [output.mp4]")
        sys.exit(1)

    input_path = sys.argv[1]
    if len(sys.argv) >= 3:
        output_path = sys.argv[2]
    else:
        base, ext = os.path.splitext(input_path)
        output_path = f"{base}_blurred{ext}"

    blur_faces(input_path, output_path)
