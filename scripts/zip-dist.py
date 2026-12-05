import os
import sys
import zipfile

dist_dir = sys.argv[1] if len(sys.argv) > 1 else 'dist'
zip_path = sys.argv[2] if len(sys.argv) > 2 else 'builda-web.zip'

if os.path.exists(zip_path):
    os.remove(zip_path)

with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(dist_dir):
        for f in files:
            # Skip hidden files like .nojekyll, source maps, and type declarations
            if f.startswith('.') or f.endswith('.map') or f.endswith('.d.ts'):
                continue
            abs_path = os.path.join(root, f)
            arcname = os.path.relpath(abs_path, dist_dir)
            z.write(abs_path, arcname)

print(f"Packed {zip_path} successfully from {dist_dir}")
