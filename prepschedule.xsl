<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
    <xsl:output method="html" indent="yes"/>

    <xsl:template match="/">
        <html>
            <head>
                <title>Prep Schedule - South Indian Meal Planner</title>
                <style>
                    :root {
                        --warning: #ff9800;
                        --info: #03a9f4;
                        --bg: #fafafa;
                    }
                    body { font-family: sans-serif; padding: 20px; background-color: var(--bg); }
                    .schedule-card { 
                        background: white; 
                        padding: 20px; 
                        border-radius: 8px; 
                        box-shadow: 0 4px 10px rgba(0,0,0,0.1);
                        max-width: 800px;
                        margin: 0 auto;
                    }
                    h1 { color: #333; border-bottom: 2px solid #eee; padding-bottom: 10px; }
                    .prep-day { margin-bottom: 30px; }
                    .prep-day-header { 
                        font-weight: bold; 
                        font-size: 1.3em; 
                        color: #555; 
                        background: #eee;
                        padding: 10px;
                        border-radius: 4px;
                    }
                    .task-list { margin-top: 10px; list-style: none; padding: 0; }
                    .task-item { 
                        display: flex; 
                        align-items: center; 
                        padding: 12px; 
                        border-bottom: 1px solid #f0f0f0;
                    }
                    .task-time { 
                        font-weight: bold; 
                        color: var(--warning); 
                        width: 100px;
                        font-size: 0.9em;
                    }
                    .task-content { flex-grow: 1; }
                    .task-recipe { font-size: 0.8em; color: #999; display: block; }
                    .task-checkbox { margin-right: 15px; width: 20px; height: 20px; }
                </style>
            </head>
            <body>
                <div class="schedule-card">
                    <h1>Kitchen Prep Schedule</h1>
                    <xsl:apply-templates select="prepschedule/day"/>
                </div>
            </body>
        </html>
    </xsl:template>

    <xsl:template match="day">
        <div class="prep-day">
            <div class="prep-day-header"><xsl:value-of select="@name"/></div>
            <ul class="task-list">
                <xsl:apply-templates select="task"/>
            </ul>
        </div>
    </xsl:template>

    <xsl:template match="task">
        <li class="task-item">
            <input type="checkbox" class="task-checkbox"/>
            <div class="task-time"><xsl:value-of select="time"/></div>
            <div class="task-content">
                <strong><xsl:value-of select="description"/></strong>
                <span class="task-recipe">For recipe: <xsl:value-of select="recipe"/></span>
            </div>
        </li>
    </xsl:template>

</xsl:stylesheet>
