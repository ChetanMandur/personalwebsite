import { useCallback, useRef} from "react"

type UniversalPointerEventType = {
    /** Final `onPointerDown` callback function */
    onPointerDown: React.PointerEventHandler<HTMLElement>,
    /** Final `onPointerUp` callback function */
    onPointerUp: React.PointerEventHandler<HTMLElement>,
    onContextMenu: React.MouseEventHandler<HTMLElement>,
    onPointerMove: React.PointerEventHandler<HTMLElement>
}

type PointerPropType = {
    /** User defined callback function for the associated pointer action */
    action: React.PointerEventHandler<HTMLElement>,
}

type PointerPropPropagationOptionsType = {
    /** Stops any ancestors from running their event */
    stopPropagation?: boolean
    /** Forces event to run, even if a descendent has stopped the propagation of the event
     * / took lock of the event
    */
   ignorePropagation?: boolean
}

export type useUniversalPointerEventPropsType = {
    /** Data for the user defined `onPointerDown` event*/
    onDown?: PointerPropType & PointerPropPropagationOptionsType,
    /** Data for the user defined `onPointerUp` event*/
    onUp?: PointerPropType & PointerPropPropagationOptionsType,
    /** Data for the user defined `hold` action*/
    onHold?:{
        /** User defined callback function for the `onPointerHold` action */
        action: React.PointerEventHandler<HTMLElement>
        /** Optional hold duration before action is executed */
        timeout?: number
    } & PointerPropPropagationOptionsType,
    onContext?:{
        action: React.PointerEventHandler<HTMLElement>,
        timeout?:number
    } & PointerPropPropagationOptionsType,
    onMove?: PointerPropType & PointerPropPropagationOptionsType,
    /** Data for the user defined `onClick` event */
    onClick?: PointerPropType & PointerPropPropagationOptionsType
    /** Data for the `onDoubleClick` event */
    onDoubleClick?:PointerPropType & PointerPropPropagationOptionsType
    /** Data for the `onMultiClick` event*/
    onMultiClick?:{
        /** List of actions ran at specific `click` counts */
        actions:{
            /** User defined callback function for the action corresponding to the `click` counts */
            [clickCount:number]: React.PointerEventHandler<HTMLElement>
        }
    } & PointerPropPropagationOptionsType,
    /** Optional list of settings for how `click` actions are ran */
    clickOptions?: {
        /** 
         * Used to define how and which actions are ran  
         * `standard` - Works how standard `onClick` and `onDoubleClick` events work; actions are ran if the 
         * corresponding `click` amount is a multiple of the total amount of clicks  
         * `exact` - The only actions ran are the ones whos corresponding `click` amount is the same as the total amount of click
         */
        actionHandling: "standard" | "exact",

        /** Toggle that handles whether or not click actions are done after a delay or not.  
         * When `enabled`, click actions are only ran AFTER the timeout delay.  This causes a delay between click and action execution.  
         * When `disabled`, click actions are only ran instantly.  The total click amount counter is reset as normal after a delay 
        */
        cumulativeCount: boolean

        /** Handles how the total click count is counted.  
         * When `enabled`, the total click count used to determine the action is the LAST VALID click action (ie. the last amount that had a corresponding action)  
         * When `disabled`, the total click count will always be whatever the count is, ignoring if the count has a corresponding action  
         * `strictCount` is never possible when `cumulativeCount = false`
        */
        strictCount?: boolean
    } & (
        {
            cumulativeCount: true,
        }
        |
        {
            cumulativeCount: false,
            strictCount?: never
        }
    )
}

type LockType = {
    DOWN: boolean,
    UP:boolean,
    HOLD: boolean,
    CONTEXT: boolean,
    MOVE:boolean,
    CLICK:{
        SINGLE: boolean,
        DOUBLE: boolean,
        MULTI: boolean
    }
}

/** The amount of time waited for a successive click */
const MULTI_CLICK_SPEED = 230

/** 
 * Locks on `click` actions that are used to ensure only one component can use a `click` action at a time  
 * This logic is used as native `.stopPropagation()` can't be used within `click` actions  
*/
let POINTER_LOCK:LockType = {
    DOWN: false,
    UP: false,
    HOLD: false,
    CONTEXT: false,
    MOVE:false,
    CLICK:{
        SINGLE: false,
        DOUBLE: false,
        MULTI: false
    }
}

export default function useUniversalPointerEvent(
    {
        onDown, 
        onUp,
        onHold,
        onContext,
        onMove,
        onClick,
        onDoubleClick,
        onMultiClick,
        clickOptions
    }:useUniversalPointerEventPropsType

):UniversalPointerEventType{
    /**
     * The element being targeted by the `Universal Pointer Event`  
     * This is filled when `pointerDown` is called, and emptied after `onPointerClick` is ran
    */
    const element = useRef <EventTarget | null>(null)

    /**
     * The id from `setTimeout()` used to trigger the `holdAction`  
     * If the pointer is not being held down, this timeout is cleared
     */
    const holdTimeoutID = useRef<number|null>(null)


    const contextHoldTimeoutID = useRef<number|null>(null)


    // Variables used for managing the `click` events

    /**
     * The pointer actions that are considered `valid` to be executed  
     * The validity depends on whether or not the action is locked by another component
     *  and if an action even exists
    */
    const POINTER_VALID = useRef<LockType>({
        DOWN: false,
        UP: false,
        HOLD: false,
        CONTEXT: false,
        MOVE: false,
        CLICK:{
            SINGLE: false,
            DOUBLE: false,
            MULTI: false
        }
    })

    /**
     * The amount of clicks done in succession (adhearing to the click speed)  
     * This is reset back to 0 once the click event goes through (ie. when the clicks stop)
    */
    const clickCount = useRef<number>(0)

    /**
     * Records the latest valid multi click event  
     * This is the multi click action that is called after the timeout 
     * @example If there are click events for 3 and 5 clicks, and the user clicks 4 times, the action for 3 clicks is fired
     * @example If there is no `onMultiClick`, but a `onClick`, and the user clicks >1 time, then `onClick` is fired 
     * 
     */
    const clickLastValidCount = useRef<number>(-1)

    /**
     * The id from `setTimeout()` used to trigger the click action  
     * If another click is done within the click speed timeframe, this timeout is cleared
    */
    const clickCountTimeoutID = useRef<number>(-1)


    /**
     * Helper function used to obtain relevant data for locking/releasing a handler  
     * Used within `pointerLockAcquire` and `pointerLockRelease`  
     * (Due to how `CLICK` handlers are structure, if `CLICK` type is given, `undefined` variables are given) 
     */
    const getPointerLockData = useCallback((
        type: keyof LockType
    ):{
        handler: PointerPropPropagationOptionsType | undefined,
        lock: boolean | undefined,
        valid: boolean | undefined,
    }=>{

        let handler: PointerPropPropagationOptionsType | undefined = undefined
        let lock: boolean | undefined = undefined
        let valid: boolean | undefined = undefined


        switch (type) {
            case "UP":
                handler = onUp
                lock = POINTER_LOCK.UP
                valid = POINTER_VALID.current.UP        
                break;
        
            case "DOWN":
                handler = onDown
                lock = POINTER_LOCK.DOWN
                valid = POINTER_VALID.current.DOWN        
                break;
            
            case "HOLD":
                handler = onHold
                lock = POINTER_LOCK.HOLD
                valid = POINTER_VALID.current.HOLD        
                break;
            
            case "CONTEXT":
                handler = onContext
                lock = POINTER_LOCK.CONTEXT
                valid = POINTER_VALID.current.CONTEXT        
                break;
            
            case "MOVE":
                handler = onMove
                lock = POINTER_LOCK.MOVE
                valid = POINTER_VALID.current.MOVE
                break
            case "CLICK":
                break

            default:
                console.error("HANDLER TYPE NOT DEFINED")
                break;
        }

        return {handler, lock, valid}

    },[onContext, onDown, onHold, onUp])

    /**
     * Helper function used to determine if a handler is valid to run / be executed
     */
    const pointerValidityCheckHelper = useCallback(<T extends PointerPropPropagationOptionsType>(
        handler: T|undefined,
        handlerLock: boolean
    ):boolean=>{
        return (
            handler != undefined && (
                (handlerLock && handler.ignorePropagation != undefined && handler.ignorePropagation == true) ||
                (!handlerLock)
            )
        )
    },[])

    const pointerValidityCheck = useCallback((type: keyof LockType)=>{
        const {handler,lock} = getPointerLockData(type)
        
        if (type != "CLICK" && lock != undefined && handler != undefined){
            POINTER_VALID.current = {
                ...POINTER_VALID.current,
                [type]: pointerValidityCheckHelper(handler,lock)
            }
        }
        else if (type == "CLICK"){
            POINTER_VALID.current = {
                ...POINTER_VALID.current,
                CLICK:{
                    SINGLE: pointerValidityCheckHelper(onClick, POINTER_LOCK.CLICK.SINGLE),
                    DOUBLE: pointerValidityCheckHelper(onDoubleClick, POINTER_LOCK.CLICK.DOUBLE),
                    MULTI: pointerValidityCheckHelper(onMultiClick, POINTER_LOCK.CLICK.MULTI)
                }
            }
        }
    },[getPointerLockData, onClick, onDoubleClick, onMultiClick, pointerValidityCheckHelper])


    /**
     * Helper function used to determine if a handler should be locked  
     * Used within `pointerLockAcquire`
     */
    const pointerLockAcquireHelper = useCallback(<T extends PointerPropPropagationOptionsType>(
        handler: T|undefined,
        handlerLock: boolean,
        handlerValid: boolean
    ):boolean=>{
        return (
            handlerLock || (
                handlerValid && (
                    handler != undefined && (
                        handler.stopPropagation == undefined ||
                        handler.stopPropagation == true
                    )
                )
            )
        )
    },[])

    /**
     * Function used to aquire a lock on a given handler type  
     */
    const pointerLockAcquire = useCallback((
        type: keyof LockType
    )=>{
        
        const {handler, lock, valid} = getPointerLockData(type)
        

        if (type != "CLICK" && lock != undefined && valid != undefined){
            POINTER_LOCK = {
                ...POINTER_LOCK,
                [type]: pointerLockAcquireHelper(handler, lock, valid)
            }
        }
        else if (type == "CLICK" && lock == undefined && valid == undefined){
            POINTER_LOCK = {
                ...POINTER_LOCK,
                "CLICK": {
                    "SINGLE": pointerLockAcquireHelper(onClick, POINTER_LOCK.CLICK.SINGLE, POINTER_VALID.current.CLICK.SINGLE),
                    "DOUBLE": pointerLockAcquireHelper(onDoubleClick, POINTER_LOCK.CLICK.DOUBLE, POINTER_VALID.current.CLICK.DOUBLE),
                    "MULTI": pointerLockAcquireHelper(onMultiClick, POINTER_LOCK.CLICK.MULTI, POINTER_VALID.current.CLICK.MULTI),
                }
            }
        }
    },[getPointerLockData, onClick, onDoubleClick, onMultiClick, pointerLockAcquireHelper])

    /**
     * Helper function used to determine if a handler lock should be released  
     * Used within `pointerLockRelease`
     */
    const pointerLockReleaseHelper = useCallback((
        handlerLock: boolean,
        handlerValid: boolean
    ):boolean=>{
        return handlerValid ? false : handlerLock
    },[])

    /**
     * Function used to release the lock on a given handler type
     */
    const pointerLockRelease = useCallback((
        type: keyof LockType
    )=>{
        
        const {lock, valid} = getPointerLockData(type)
        

        if (type != "CLICK" && lock != undefined && valid != undefined) {
            POINTER_LOCK = {
                ...POINTER_LOCK,
                [type]: pointerLockReleaseHelper(lock, valid)
            }
        }
        else if (type == "CLICK" && lock == undefined && valid == undefined) {
            POINTER_LOCK = {
                ...POINTER_LOCK,
                "CLICK": {
                    "SINGLE": pointerLockReleaseHelper(POINTER_LOCK.CLICK.SINGLE, POINTER_VALID.current.CLICK.SINGLE),
                    "DOUBLE": pointerLockReleaseHelper(POINTER_LOCK.CLICK.DOUBLE, POINTER_VALID.current.CLICK.DOUBLE),
                    "MULTI": pointerLockReleaseHelper(POINTER_LOCK.CLICK.MULTI, POINTER_VALID.current.CLICK.MULTI),
                }
            }
        }
    },[getPointerLockData, pointerLockReleaseHelper])

    /**
     * Used to handle click events when using the `standard` handling implementation  
     * Only executes actions that are multiples of the `clickUsedValue` amount  
     * (The actions associated amount must also be less than or equal to the amount of `clickUsedValue`) 
     * 
     * @param {React.PointerEvent<HTMLElement>} event - The `pointerUp` event associated with the click event
     * @param {number} clickUsedValue - The value of number of clicks used by the handler 
     */
    const pointerStandardClick = useCallback((event:React.PointerEvent<HTMLElement>, clickUsedValue:number)=>{
        if (clickUsedValue >= 1 && clickUsedValue % 1 == 0 && onClick && POINTER_VALID.current.CLICK.SINGLE){
            onClick.action(event)
        }

        if (clickUsedValue >= 2 && clickUsedValue % 2 == 0 && onDoubleClick && POINTER_VALID.current.CLICK.DOUBLE){
            onDoubleClick.action(event)
        }

        if (onMultiClick && POINTER_VALID.current.CLICK.MULTI){
            Object.entries(onMultiClick.actions).forEach(([amount, action])=>{
                const amountNumber = Number(amount)
                if (clickUsedValue >= amountNumber && clickUsedValue % amountNumber == 0){
                    action(event)
                }
            })
        }
    },[onClick, onDoubleClick, onMultiClick])


    /**
     * Used to handle click events when using the `exact` handling implementation  
     * Only calls actions associated with the exact `clickUsedValue` amount
     * 
     * @param {React.PointerEvent<HTMLElement>} event - The `pointerUp` event associated with the click event
     * @param {number} clickUsedValue - The value of number of clicks used by the handler 
     */
    const pointerExactClick = useCallback((event:React.PointerEvent<HTMLElement>, clickUsedValue:number)=>{
        switch (clickUsedValue) {
            case 1:
                if (onClick && POINTER_VALID.current.CLICK.SINGLE){
                    onClick.action(event)
                }
                break;
            case 2:
                if (onDoubleClick && POINTER_VALID.current.CLICK.DOUBLE){
                    onDoubleClick.action(event)
                }
                break;
            default:
                break;
        }

        if (onMultiClick && onMultiClick.actions[clickUsedValue] && POINTER_VALID.current.CLICK.MULTI){
            onMultiClick.actions[clickUsedValue](event)
        }
    },[onClick, onDoubleClick, onMultiClick])

    /**
     * Used to help point `click` events to the correct handling implementation based on it's `actionHandling`/`clickOptions`
     * 
     * @param {React.PointerEvent<HTMLElement>} event - The `pointerUp` event associated with the click event
     * @param {number} clickUsedValue - The value of number of clicks used by the handler 
     */
    const onPointerClickHelper = useCallback((event:React.PointerEvent<HTMLElement>, clickUsedValue:number)=>{
        if ((clickOptions && clickOptions.actionHandling == "standard") || (clickOptions == undefined)){
            pointerStandardClick(event, clickUsedValue)
        }
        else{
            pointerExactClick(event, clickUsedValue)
        }
    },[clickOptions, pointerExactClick, pointerStandardClick])

    /**
     * Handler for click events used within `onPointerDown`
     * Handles both `onClick`, `onDoubleClick`, and `onMultiClick`  
     * Called when `pointerUp` is done anywhere (ie. the `document`) after a `pointerDown` occurs on the target element  
     * @param {PointerEvent} event - The `pointerUp` event associated with the click event
    */
    const onPointerClick = useCallback((event:React.PointerEvent<HTMLElement>)=>{
        
        
        // Since this is coming from a `pointerUp` event attached to `document`, the `event.target` can differ from the intented element
        // Need to check if `pointerUp` occured on the element we are targetting
        if (event.target == element.current){
            // Clear any current timeout from the previous click
            clearTimeout(clickCountTimeoutID.current)

            clickCount.current += 1

            // If `cumulativeCount` is disabled, run the action immediately
            if ((clickOptions && !clickOptions.cumulativeCount) || clickOptions == undefined){
                onPointerClickHelper(event, clickCount.current)
            }
            else{
                // `clickLastValidCount` is only available when `cumulativeCount` is enabled
                if (
                    (clickCount.current == 1 && onClick)
                    ||
                    (clickCount.current == 2 && onDoubleClick)
                    ||
                    onMultiClick && onMultiClick.actions[clickCount.current]
                ){
                    clickLastValidCount.current = clickCount.current
                }
            }


            clickCountTimeoutID.current = setTimeout(()=>{
                // If `cumulativeCount` is enabled, include action execution within the timeout
                if (clickOptions && clickOptions.cumulativeCount){
                    onPointerClickHelper(event, (clickOptions == undefined || clickOptions.strictCount == undefined || clickOptions.strictCount == true) ? clickCount.current : clickLastValidCount.current)
                }

                // Always reset values after successful timeout
                clickCount.current = 0
                clickLastValidCount.current = -1
            }, MULTI_CLICK_SPEED)
        } else{
            clearTimeout(holdTimeoutID.current!)
            pointerLockRelease("HOLD")

            clearTimeout(contextHoldTimeoutID.current!)
            pointerLockRelease("CONTEXT")
        }
        
        // Clear whatever current element reference is
        element.current = null
    },[pointerLockRelease, clickOptions, onPointerClickHelper, onClick, onDoubleClick, onMultiClick])

    /**
     * The returned `onPointerDown` handler
     * Used to define a `onPointerDown` event that still calls the provided action,
     * along with logic to work with the other features of `useUniversalPointerEvent` 
     */
    const onPointerDown = useCallback((event:React.PointerEvent<HTMLElement>) => {
        /**
         * Used to abort the `pointerup` event attached to `document` once the hold action occurs
        */
        const abortController:AbortController = new AbortController()

        pointerValidityCheck("DOWN")
        pointerValidityCheck("HOLD")
        pointerValidityCheck("CONTEXT")
        pointerValidityCheck("CLICK")

        // Only valid if it's the left mouse button / primary pointer button
        if (event.button === 0){
            // HOLD ACTION HANDLING ---------------------------------------------------
            if (POINTER_VALID.current.HOLD){
                pointerLockAcquire("HOLD")
                holdTimeoutID.current = setTimeout(()=>{
                    abortController.abort()
                    pointerLockRelease("CLICK")
                    onHold!.action(event)
                    pointerLockRelease("HOLD")
                },onHold!.timeout ?? 1000)
            }
            // CONTEXT HOLD ACTION HANDLING -------------------------------------------
            // If a `onContext` action is defined, and the pointer is tocuh, start the timeout 
            if (event.pointerType == "touch"){
                if (POINTER_VALID.current.CONTEXT){
                    pointerLockAcquire("CONTEXT")
                    contextHoldTimeoutID.current = setTimeout(()=>{
                        event.preventDefault()
                        
                        abortController.abort()
                        pointerLockRelease("CLICK")

                        onContext!.action(event)
                        pointerLockRelease("CONTEXT")
                    }, onContext!.timeout ?? 500)
                }
            }
            // DOWN ACTION HANDLING ---------------------------------------------------
            if (POINTER_VALID.current.DOWN){
                pointerLockAcquire("DOWN")
                onDown!.action(event)
                queueMicrotask(()=>{
                    pointerLockRelease("DOWN")
                })
            }

            // CLICK ACTION HANDLING ---------------------------------------------------
            // Store the target element data and attach the `onPointerClick` action
            element.current = event.target
            
            // If any of the attatched click events are valid to run
            if (
                POINTER_VALID.current.CLICK.SINGLE ||
                POINTER_VALID.current.CLICK.DOUBLE || 
                POINTER_VALID.current.CLICK.MULTI
            ){
                pointerLockAcquire("CLICK")
                
                // Ready the `click` event on the incoming `pointerup` event
                document.addEventListener("pointerup", ()=>{
                    onPointerClick(event)
                    pointerLockRelease("CLICK")
                }, {once:true,signal: abortController.signal})
            }

        }
        
    }, [onContext, onDown, onHold, onPointerClick, pointerLockAcquire, pointerLockRelease, pointerValidityCheck])

    /**
     * The returned `onPointerUp` handler  
     * Used to define a `onPointerUp` event that still calls the provided action,
     * along with logic to work with the other features of `useUniversalPointerEvent` 
     */
    const onPointerUp = useCallback((event:React.PointerEvent<HTMLElement>) =>{

        // Only valid if it's the left mouse button / primary pointer button
        if (event.button === 0){
            // Clear the current timeouts for hold actions
            clearTimeout(holdTimeoutID.current!)
            pointerLockRelease("HOLD")
            
            clearTimeout(contextHoldTimeoutID.current!)
            pointerLockRelease("CONTEXT")

            // If a `upAction` is defined, call the action
            pointerValidityCheck("UP")
            if (POINTER_VALID.current.UP){
                pointerLockAcquire("UP")
                onUp!.action(event)
                queueMicrotask(()=>{
                    pointerLockRelease("UP")
                })
            }
        }
    },[onUp, pointerLockAcquire, pointerLockRelease, pointerValidityCheck])

    const onContextMenu = useCallback((event:React.MouseEvent<HTMLElement>)=>{
        pointerValidityCheck("CONTEXT")

        if (POINTER_VALID.current.CONTEXT){
            pointerLockAcquire("CONTEXT")
            event.preventDefault()
            onContext!.action(event as React.PointerEvent<HTMLElement>)
            queueMicrotask(()=>{
                pointerLockRelease("CONTEXT")
            })
        }
    },[onContext, pointerLockAcquire, pointerLockRelease, pointerValidityCheck])

    const onPointerMove = useCallback((event:React.PointerEvent<HTMLElement>)=>{
        // Clear the current timeouts for hold actions
        clearTimeout(holdTimeoutID.current!)
        pointerLockRelease("HOLD")
        
        clearTimeout(contextHoldTimeoutID.current!)
        pointerLockRelease("CONTEXT")
        
        pointerValidityCheck("MOVE")
        if (POINTER_VALID.current.MOVE){
            pointerLockAcquire("MOVE")
            onMove!.action(event)
            queueMicrotask(()=>{
                pointerLockRelease("MOVE")
            })
        }
    },[onMove, pointerLockAcquire, pointerLockRelease, pointerValidityCheck])


    return {onPointerDown, onPointerUp, onContextMenu, onPointerMove} 

}