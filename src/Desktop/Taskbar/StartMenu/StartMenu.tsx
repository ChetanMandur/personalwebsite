import { useCallback, useContext } from "react"
import "./StartMenu.css"
import { AppList, AppProperties } from "../../../Apps/Apps"
import { StartMenuContext } from "../../Contexts/StartMenuContext"
import { RunningAppsContext } from "../../Contexts/RunningAppsContext"
import { FileExplorerProps } from "../../../Apps/FileExplorer/FileExplorer"
import { SystemAlertProps } from "../../../Apps/SystemAlert/SystemAlert"
import useUniversalPointerEvent, { useUniversalPointerEventPropsType } from "../../Hooks/useUniversalPointerEvent"

function AppEntry({name, properties}:{name:string, properties:AppProperties}){
  const {setStartMenuOpen} = useContext(StartMenuContext)
  const {runningAppsDispatch} = useContext(RunningAppsContext)

  return ( 
    <div className="app-entry" key={name+"startMenuEntry"}
      {
        ...useUniversalPointerEvent({
          onClick:{
            action(){
              runningAppsDispatch({type:"ADD", app_name:name})
              setStartMenuOpen(false)
            }
          },
        })
      }
    >
      <div className="app-entry-icon"> <img src={properties.icon}/></div>
      <div className="app-entry-name"> {properties.name}</div>
    </div>
  )  
}

export default function StartMenu(){
  const {setStartMenuOpen} = useContext(StartMenuContext)
  const {runningAppsDispatch} = useContext(RunningAppsContext)


  const AppListArray = Object.entries(AppList)

  const fileExplorerUniversalPointerEvent = useCallback((defaultPath:string)=>{
    return {
      onClick:{
        action(){
          runningAppsDispatch({type:"ADD", app_name:"FileExplorer", props:{path:defaultPath} as FileExplorerProps})
          setStartMenuOpen(false)
        }
      },
    } as useUniversalPointerEventPropsType
  },[runningAppsDispatch, setStartMenuOpen])


  return(<div className="start-menu">
    <div className="app-list">
      {AppListArray.filter((item)=>{
        return !item[1].hidden
      }).map( (item) => { 
          return <AppEntry name={item[0]} properties={item[1]} />
        })
      }
    </div>
    <div className="side-panel">
      <div className="profile-details">
        {/* <img className="common-border profile-picture" src="https://avatars.githubusercontent.com/u/25832939?v=4" alt="" /> */}
        {/* <img className="common-border profile-picture" src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/Doolhofzwam_%28Daedalea_quercina%29_30-11-2022._%28d.j.b%29.jpg/2560px-Doolhofzwam_%28Daedalea_quercina%29_30-11-2022._%28d.j.b%29.jpg" alt="" /> */}
        {/* <img className="common-border profile-picture" src="https://placecats.com/neo/300/200" alt="" /> */}
        <img className="common-border profile-picture" src="system/images/StartMenu/placecatneo.jpeg" alt="" />
        <div className="profile-name">Chetan Mandur</div>
      </div>
      <div className="actions">
        <div className="common-border action-button" {...useUniversalPointerEvent(fileExplorerUniversalPointerEvent("Photos"))}> <img src="system/images/StartMenu/image[486698].svg" alt="" /> Photos</div>
        <div className="common-border action-button" {...useUniversalPointerEvent(fileExplorerUniversalPointerEvent("Videos"))} > <img src="system/images/StartMenu/video-file[486906].svg" alt="" /> Videos</div>
        <div className="common-border action-button" {...useUniversalPointerEvent(fileExplorerUniversalPointerEvent("Documents"))}> <img src="system/images/StartMenu/folder-open[486674].svg" alt="" /> Documents</div>
        <div className="common-border action-button"
        {...useUniversalPointerEvent({
          onClick:{
            action(){
              runningAppsDispatch({
                type:"ADD",
                app_name:"SystemAlert",
                props:{
                  title:"Error",
                  titleDetails:"Feature Not Implemented",
                  message:"The Settings app does not exist yet!\n I'm sorry to disappoint :(\nComing soon!",
                  closeButton:{enabled:true, text:"Lame."}
                } as SystemAlertProps
              }); 
              setStartMenuOpen(false)
            }
          },
        })}
        >
          <img src="system/images/StartMenu/settings[435417].svg" alt="" />
          Settings
        </div>

      </div>
    </div>
  </div>
  )
}