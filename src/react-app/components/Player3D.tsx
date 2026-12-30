import React, { useEffect, useRef } from 'react';
import { Render } from 'skin3d';

export const SkinViewer: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Render | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    viewerRef.current = new Render({

      width: 400,
      height: 600,
      skin: 'https://mc-heads.net/skin/Steve',
    });

    return () => {
      // Cleanup if needed
    };
  }, []);

  return <div ref={containerRef} style={{ width: '400px', height: '600px' }} />;
};

function Player3D(){
    return(
        <body>
            <div id="canvas-container"></div>
            <script type="module" src="./main.js"></script>
        </body>
    );
}

export default Player3D;