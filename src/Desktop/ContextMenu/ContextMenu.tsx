import React, { useContext, useLayoutEffect, useRef, useState } from "react"
import "./ContextMenu.css"
import { ContextMenuContext, ContextMenuContextType, contextMenuPropagation } from "../Contexts/ContextMenuContext"
import useUniversalPointerEvent from "../Hooks/useUniversalPointerEvent";



export default function ContextMenu(){
    const contextMenuRef = useRef<HTMLDivElement>(null);
    const {contextMenuData}=useContext(ContextMenuContext)
    const [height, setHeight] = useState(0)

    useLayoutEffect(()=>{
        setHeight(contextMenuRef.current!.offsetHeight!)  
    },[contextMenuData])

    const contextStyle :React.CSSProperties = (contextMenuData.y > window.innerHeight/2)? {
        left: contextMenuData.x,
        top: contextMenuData.y - height,

    } : {
        left: contextMenuData.x,
        top: contextMenuData.y,
    }

    return(
        <div className="context-menu" ref={contextMenuRef} style={contextStyle}>
            { 
            Object.entries(contextMenuData.options).map((option, index)=>{

                return <ContextMenuOption option={option} index={index} />
            })
            }
        </div>
    )
}

// top 10 typing of all time
function ContextMenuOption({option,index}:{option:[string, ContextMenuContextType["contextMenuData"]["options"][keyof ContextMenuContextType["contextMenuData"]["options"]]], index:number}){
    const {contextMenuDispatch} = useContext(ContextMenuContext)
    
    return(
        <div key={index+"contextMenuOption"} className="context-menu-option"
            {...useUniversalPointerEvent({
                onDown:{
                    action(event){
                        contextMenuPropagation(event)
                    }
                },
                onClick:{
                    action(){
                        option[1]()
                        contextMenuDispatch({type:"HIDE"})  
                    }
                },
            })}
        >
            {option[0]}
        </div>
    )
}