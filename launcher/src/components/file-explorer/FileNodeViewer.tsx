"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n/i18n';
import { Icon } from '@iconify/react';
import { cn } from '../../lib/utils';
import type { FileNode } from '../../types/fileSystem'; // Adjust path as necessary
import { Checkbox } from '../ui/Checkbox'; // Adjust path as necessary
import { formatBytes } from '../../utils/format-file-size';
import { preselectedPaths, toggledSelection } from '../../utils/file-tree-selection';
import { useThemeStore } from '../../store/useThemeStore'; // For styling consistency if needed

// Helper to format date
export function formatDate(timestamp: number | null): string {
  if (timestamp === null) return 'N/A';
  // Assuming timestamp is in seconds, convert to milliseconds for Date constructor
  return new Date(timestamp * 1000).toLocaleString(i18n.language);
}

interface FileNodeItemProps {
  node: FileNode;
  depth: number;
  isExpanded: boolean;
  isSelected: boolean;
  onToggleExpand: (path: string, event?: React.MouseEvent) => void;
  onNodeSelected: (node: FileNode, event: React.MouseEvent | React.ChangeEvent<HTMLInputElement>) => void;
  checkboxesEnabled: boolean;
  isBackgroundAnimationEnabled: boolean;
  expandedNodes: Set<string>; 
  selectedFiles: Set<string>;
}

const FileNodeItem: React.FC<FileNodeItemProps> = ({
  node,
  depth: currentDepth,
  isExpanded: currentIsExpanded,
  isSelected: currentIsSelected,
  onToggleExpand,
  onNodeSelected,
  checkboxesEnabled,
  isBackgroundAnimationEnabled,
  expandedNodes,
  selectedFiles,
}) => {

  const handleContentDivClick = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('.filenode-checkbox-area')) {
        event.stopPropagation();
        return;
    }

    if (node.is_dir) {
        onToggleExpand(node.path, event); 
    } else if (!checkboxesEnabled) {
        onNodeSelected(node, event);
    }
  };  const handleCheckboxChange = (event: any) => {
    if (event.stopPropagation) {
      event.stopPropagation();
    }
    onNodeSelected(node, event);
  };

  return (
    <li
      className={cn(
        'file-node list-none',
        node.is_dir ? 'directory' : 'file',
      )}
      style={{ paddingLeft: `${currentDepth * 1.5}rem` }}
    >
      <div 
        className={cn(
            "look-set-node node-content flex items-center py-1.5 px-2",
            {"cursor-pointer": node.is_dir || !checkboxesEnabled || checkboxesEnabled && !node.is_dir },
        )}
        onClick={handleContentDivClick}
      >
        {node.is_dir ? (
          <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.path, e);
            }}
            className="expand-toggle-button p-0.5 mr-1 text-white/70 hover:text-white flex-shrink-0"
            aria-label={currentIsExpanded ? 'Collapse' : 'Expand'}
          >
            <Icon icon={currentIsExpanded ? "solar:alt-arrow-down-linear" : "solar:alt-arrow-right-linear"} className="w-4 h-4" />
          </button>
        ) : (
          <span className="expand-placeholder w-[20px] mr-1 flex-shrink-0"></span>
        )}        {checkboxesEnabled && (
          <div className="filenode-checkbox-area mr-2 flex-shrink-0 self-center">
            <Checkbox
              checked={currentIsSelected}
              onChange={handleCheckboxChange}
              customSize="sm"
            />
          </div>
        )}

        <Icon icon={node.is_dir ? "solar:folder-linear" : "solar:document-linear"} className="w-4 h-4 mr-2 flex-shrink-0 self-center" />
        
        <span 
            className={cn(
              "node-name flex-1 truncate text-sm self-center", 
              {"cursor-pointer": node.is_dir || checkboxesEnabled && !node.is_dir }
            )}
            onClick={(e) => {
                e.stopPropagation();
                if (node.is_dir) {
                    onToggleExpand(node.path, e);
                } else if (checkboxesEnabled) {
                    onNodeSelected(node, e);
                } 
            }}
        >
          {node.name}
        </span>

        {!node.is_dir && (
          <span className="node-size look-set-hint w-[70px] text-right mr-2 tabular-nums flex-shrink-0 self-center">
            {formatBytes(node.size)}
          </span>
        )}
        <span className="node-date look-set-hint w-[150px] text-right tabular-nums flex-shrink-0 self-center">
          {formatDate(node.last_modified)}
        </span>
      </div>

      {node.is_dir && currentIsExpanded && node.children && node.children.length > 0 && (
        <ul className="file-children list-none p-0 mt-0.5">
          {node.children.map((childNode) => (
            <FileNodeItem
              key={childNode.path}
              node={childNode}
              depth={currentDepth + 1}
              isExpanded={expandedNodes.has(childNode.path)}
              isSelected={selectedFiles.has(childNode.path)}
              onToggleExpand={onToggleExpand}
              onNodeSelected={onNodeSelected}
              checkboxesEnabled={checkboxesEnabled}
              isBackgroundAnimationEnabled={isBackgroundAnimationEnabled}
              expandedNodes={expandedNodes}
              selectedFiles={selectedFiles}
            />
          ))}
        </ul>
      )}
    </li>
  );
};


export interface FileNodeViewerProps {
  rootNode: FileNode | null;
  loading: boolean;
  error: string | null;
  selectedFiles: Set<string>;
  onSelectionChange: (newSelectedFiles: Set<string>) => void;
  checkboxesEnabled?: boolean;
  /** Namen direkt im Wurzelordner, die am Anfang ausgewählt sind (siehe file-tree-selection). */
  preSelectNames?: readonly string[];
  hideRootNode?: boolean;
  defaultRootCollapsed?: boolean;
  className?: string;
}

export const FileNodeViewer: React.FC<FileNodeViewerProps> = ({
  rootNode,
  loading,
  error,
  selectedFiles,
  onSelectionChange,
  checkboxesEnabled = true,
  preSelectNames = [],
  hideRootNode = false,
  defaultRootCollapsed = false,
  className,
}) => {
  const { t } = useTranslation();
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [initialSetupDone, setInitialSetupDone] = useState(false);
  const isBackgroundAnimationEnabled = useThemeStore((state) => state.isBackgroundAnimationEnabled);


  useEffect(() => {
    if (!rootNode || initialSetupDone) return;

    if (!hideRootNode && rootNode.path && !defaultRootCollapsed) {
      setExpandedNodes(new Set([rootNode.path]));
    }

    const missing = [...preselectedPaths(rootNode, preSelectNames)].filter((path) => !selectedFiles.has(path));
    if (missing.length > 0) {
      onSelectionChange(new Set([...selectedFiles, ...missing]));
    }
    setInitialSetupDone(true);
  }, [
    rootNode,
    preSelectNames,
    defaultRootCollapsed,
    hideRootNode,
    onSelectionChange,
    initialSetupDone,
    selectedFiles,
  ]);


  const handleToggleExpand = useCallback((path: string, event?: React.MouseEvent) => {
    event?.stopPropagation();
    setExpandedNodes((prevExpanded) => {
      const newExpanded = new Set(prevExpanded);
      if (newExpanded.has(path)) {
        newExpanded.delete(path);
      } else {
        newExpanded.add(path);
      }
      return newExpanded;
    });
  }, []);  const handleNodeSelected = useCallback((node: FileNode, event: React.MouseEvent | React.ChangeEvent<HTMLInputElement>) => {
    if (event.stopPropagation) {
      event.stopPropagation();
    }
    if (!rootNode) return;

    let targetNodeIsNowSelected: boolean;

    if ('target' in event && event.target && 'checked' in event.target) {
        targetNodeIsNowSelected = (event.target as any).checked;
    } else {
        const isCurrentlySelected = selectedFiles.has(node.path);
        targetNodeIsNowSelected = !isCurrentlySelected;
    }

    onSelectionChange(toggledSelection(rootNode, selectedFiles, node, targetNodeIsNowSelected));
  }, [rootNode, selectedFiles, onSelectionChange]);


  const renderNodeRecursive = (node: FileNode, depth: number): JSX.Element => {
    return (
      <FileNodeItem
        key={node.path}
        node={node}
        depth={depth}
        isExpanded={expandedNodes.has(node.path)}
        isSelected={selectedFiles.has(node.path)}
        onToggleExpand={handleToggleExpand}
        onNodeSelected={handleNodeSelected}
        checkboxesEnabled={checkboxesEnabled}
        isBackgroundAnimationEnabled={isBackgroundAnimationEnabled}
        expandedNodes={expandedNodes}
        selectedFiles={selectedFiles}
      />
    );
  };

  if (loading) {
    return <div className="p-4 text-center text-white/70 font-minecraft">{t('files.loading_structure')}</div>;
  }

  if (error) {
    return <div className="p-4 text-center text-red-400 font-minecraft">{t('common.error')}: {error}</div>;
  }

  if (!rootNode) {
    return <div className="p-4 text-center text-white/70 font-minecraft">{t('files.no_structure_available')}</div>;
  }

  const nodesToRender = hideRootNode ? rootNode.children || [] : [rootNode];

  return (
    <ul className={cn("file-tree list-none p-0 m-0", className)}>
      {nodesToRender.map((node) => renderNodeRecursive(node, 0))}
    </ul>
  );
}; 