import { ColorSwatch, Group } from '@mantine/core';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { DndContext, DragEndEvent, useDraggable } from '@dnd-kit/core';
import { SWATCHES } from '@/constants';

interface GeneratedResult {
    expression: string;
    answer: string;
}

interface Response {
    expr: string;
    result: string;
    assign: boolean;
}

interface LatexItem {
    id: string;
    content: string;
    position: { x: number, y: number };
}

interface DraggableLatexProps {
    id: string;
    content: string;
    position: { x: number, y: number };
    onPositionChange: (position: { x: number, y: number }) => void;
}

interface Position {
    x: number;
    y: number;
}

// Add this interface for MathJax global
declare global {
    interface Window {
        MathJax: {
            Hub: {
                Queue: (args: any[]) => void;
                Config: (config: any) => void;
            }
        }
    }
}

function DraggableLatex({ id, content, position, onPositionChange }: DraggableLatexProps) {
    const { attributes, listeners, setNodeRef, transform } = useDraggable({ id });
    
    const style: React.CSSProperties = {
        position: 'absolute',
        left: position.x,
        top: position.y,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    };

    return (
        <div 
            ref={setNodeRef} 
            style={style} 
            className="p-2 text-white rounded shadow-md cursor-move"
            {...listeners}
            {...attributes}
        >
            <div className="latex-content">{content}</div>
        </div>
    );
}

export default function Home() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [isDrawing, setIsDrawing] = useState<boolean>(false);
    const [color, setColor] = useState<string>('rgb(255, 255, 255)');
    const [reset, setReset] = useState<boolean>(false);
    const [dictOfVars, setDictOfVars] = useState<Record<string, string>>({});
    const [result, setResult] = useState<GeneratedResult | undefined>();
    const [latexItems, setLatexItems] = useState<LatexItem[]>([]);
    
    useEffect(() => {
        if (latexItems.length > 0 && window.MathJax) {
            setTimeout(() => {
                window.MathJax.Hub.Queue(["Typeset", window.MathJax.Hub]);
            }, 0);
        }
    }, [latexItems]);

    useEffect(() => {
        if (result) {
            renderLatexToCanvas(result.expression, result.answer);
        }
    }, [result]);

    useEffect(() => {
        if (reset) {
            resetCanvas();
            setLatexItems([]);
            setResult(undefined);
            setDictOfVars({});
            setReset(false);
        }
    }, [reset]);

    useEffect(() => {
        const canvas = canvasRef.current;
    
        if (canvas) {
            canvas.style.background = 'black';
            const ctx = canvas.getContext('2d');
            if (ctx) {
                canvas.width = window.innerWidth;
                canvas.height = window.innerHeight - canvas.offsetTop;
                ctx.lineCap = 'round';
                ctx.lineWidth = 3;
            }
        }
        
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/mathjax/2.7.9/MathJax.js?config=TeX-MML-AM_CHTML';
        script.async = true;
        document.head.appendChild(script);

        script.onload = () => {
            window.MathJax.Hub.Config({
                tex2jax: {inlineMath: [['$', '$'], ['\\(', '\\)']]},
            });
        };

        return () => {
            document.head.removeChild(script);
        };
    }, []);

    const renderLatexToCanvas = (expression: string, answer: string): void => {
        const latex = `\\(\\LARGE{${expression} = ${answer}}\\)`;
        
        // Find the center of the drawn content
        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                let minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0;
    
                for (let y = 0; y < canvas.height; y++) {
                    for (let x = 0; x < canvas.width; x++) {
                        const i = (y * canvas.width + x) * 4;
                        if (imageData.data[i + 3] > 0) {  // If pixel is not transparent
                            minX = Math.min(minX, x);
                            minY = Math.min(minY, y);
                            maxX = Math.max(maxX, x);
                            maxY = Math.max(maxY, y);
                        }
                    }
                }
    
                const centerX = (minX + maxX) / 2;
                const centerY = (minY + maxY) / 2;
                
                const newLatexItem: LatexItem = {
                    id: `latex-${Date.now()}`,
                    content: latex,
                    position: { x: centerX, y: centerY }
                };
                
                setLatexItems(prev => [...prev, newLatexItem]);
                
                // Clear the canvas after adding the latex
                ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
        }
    };

    const resetCanvas = (): void => {
        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
        }
    };

    const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>): void => {
        const canvas = canvasRef.current;
        if (canvas) {
            canvas.style.background = 'black';
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.beginPath();
                ctx.moveTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                setIsDrawing(true);
            }
        }
    };
    
    const draw = (e: React.MouseEvent<HTMLCanvasElement>): void => {
        if (!isDrawing) {
            return;
        }
        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.strokeStyle = color;
                ctx.lineTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                ctx.stroke();
            }
        }
    };
    
    const stopDrawing = (): void => {
        setIsDrawing(false);
    };  

    const runRoute = async (): Promise<void> => {
        const canvas = canvasRef.current;
    
        if (canvas) {
            const response = await axios({
                method: 'post',
                url: `${import.meta.env.VITE_API_URL}/calculate`,
                data: {
                    image: canvas.toDataURL('image/png'),
                    dict_of_vars: dictOfVars
                }
            });

            const resp = await response.data;
            console.log('Response', resp);
            resp.data.forEach((data: Response) => {
                if (data.assign === true) {
                    setDictOfVars(prev => ({
                        ...prev,
                        [data.expr]: data.result
                    }));
                }
                
                setTimeout(() => {
                    setResult({
                        expression: data.expr,
                        answer: data.result
                    });
                }, 100);
            });
        }
    };

    const handleDragEnd = (event: DragEndEvent): void => {
        const { active, delta } = event;
        
        setLatexItems(items => 
            items.map(item => {
                if (item.id === active.id) {
                    return {
                        ...item,
                        position: {
                            x: item.position.x + delta.x,
                            y: item.position.y + delta.y
                        }
                    };
                }
                return item;
            })
        );
    };

    return (
        <DndContext onDragEnd={handleDragEnd}>
            <div className='grid grid-cols-3 gap-2'>
                <Button
                    onClick={() => setReset(true)}
                    className='z-20 bg-black text-white'
                    variant='default' 
                    color='black'
                >
                    Reset
                </Button>
                <Group className='z-20'>
                    {SWATCHES.map((swatch) => (
                        <ColorSwatch key={swatch} color={swatch} onClick={() => setColor(swatch)} />
                    ))}
                </Group>
                <Button
                    onClick={runRoute}
                    className='z-20 bg-black text-white'
                    variant='default'
                    color='white'
                >
                    Run
                </Button>
            </div>
            <canvas
                ref={canvasRef}
                id='canvas'
                className='absolute top-0 left-0 w-full h-full'
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseOut={stopDrawing}
            />

            {latexItems.map((item) => (
                <DraggableLatex
                    key={item.id}
                    id={item.id}
                    content={item.content}
                    position={item.position}
                    onPositionChange={(newPos) => {
                        setLatexItems(items => 
                            items.map(i => i.id === item.id ? {...i, position: newPos} : i)
                        );
                    }}
                />
            ))}
        </DndContext>
    );
}